// ============================================================
// MiMic Lab Manager — absences / smart working → Google Calendar
// ============================================================
// Supabase Edge Function "gcal-sync" (Deno, no dependencies).
// Database side: scripts/supabase-2026-12-gcal-absences.sql.
//
// One way, portal → Google. Each run:
//   1. gcal_sync_begin()  — the database says whether a run was requested
//      and, if so, which events should be on the calendar;
//   2. the events this function created (private property
//      mimicSource = "absence") are listed and made to match: missing ones
//      are inserted, changed ones updated, the rest deleted. Events created
//      by people are never read, changed or deleted;
//   3. gcal_sync_finish() — the outcome goes back to the database
//      (SELECT * FROM gcal_sync_status();).
//
// The caller decides nothing and sends nothing: when the database has no
// run pending the function does nothing. That is why it is deployed with
// "Verify JWT" off (pg_cron calls it through pg_net, without a key).
//
// Secrets (Dashboard → Edge Functions → Secrets):
//   GOOGLE_SERVICE_ACCOUNT_JSON   the whole JSON key file of the service account
//   GCAL_CALENDAR_ID              Calendar settings → "Integrate calendar" → Calendar ID
//   SB_SECRET_KEY                 only if the legacy service_role key is ever
//                                 disabled (SUPABASE_SERVICE_ROLE_KEY is built in)
//
// Deploy:
//   supabase functions deploy gcal-sync --project-ref <ref> --no-verify-jwt
// ============================================================

const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_API = "https://www.googleapis.com/calendar/v3";
const GOOGLE_SCOPE = "https://www.googleapis.com/auth/calendar.events";
const SOURCE = "absence"; // extendedProperties.private.mimicSource
const BUDGET_MS = 40_000; // stop starting new writes after this; the next run continues
const MAX_WRITES = 250; // per run
const PARALLEL = 4;

interface Desired {
  id: string;
  hash: string;
  event: Record<string, unknown>;
}

interface Begin {
  run: boolean;
  token?: string;
  window_start?: string; // YYYY-MM-DD
  fingerprint?: string;
  events?: Desired[];
}

interface GoogleEvent {
  id: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
  extendedProperties?: { private?: Record<string, string> };
}

interface Outcome {
  ok: boolean;
  partial: boolean;
  detail: Record<string, unknown>;
}

/** A problem to show as it is in gcal_sync_status(). */
class SyncError extends Error {}

class GoogleError extends Error {
  constructor(public status: number, message: string, public reason: string) {
    super(message);
  }
}

const env = (name: string): string => (Deno.env.get(name) ?? "").trim();
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

// ------------------------------------------------------------
// Database (PostgREST, service role)
// ------------------------------------------------------------
async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const base = env("SUPABASE_URL");
  const key = env("SB_SECRET_KEY") || env("SUPABASE_SERVICE_ROLE_KEY");
  if (!base || !key) throw new Error("database access not configured");
  const res = await fetch(`${base}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  if (!res.ok) {
    await res.body?.cancel();
    throw new Error(`database call ${fn} failed (HTTP ${res.status})`);
  }
  return (await res.json()) as T;
}

// ------------------------------------------------------------
// Google: access token of the service account (JWT bearer grant)
// ------------------------------------------------------------
function base64url(data: string | Uint8Array): string {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function pemToDer(pem: string): ArrayBuffer {
  const b64 = pem
    .replace(/-----(BEGIN|END) PRIVATE KEY-----/g, "")
    .replace(/\\n/g, "")
    .replace(/\s+/g, "");
  const binary = atob(b64);
  const buffer = new ArrayBuffer(binary.length);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return buffer;
}

async function accessToken(clientEmail: string, privateKeyPem: string): Promise<string> {
  let key: CryptoKey;
  try {
    key = await crypto.subtle.importKey(
      "pkcs8",
      pemToDer(privateKeyPem),
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["sign"],
    );
  } catch {
    throw new SyncError("the private_key in GOOGLE_SERVICE_ACCOUNT_JSON cannot be read (paste the whole key file, unchanged)");
  }
  const now = Math.floor(Date.now() / 1000);
  const unsigned = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" })) + "." +
    base64url(JSON.stringify({ iss: clientEmail, scope: GOOGLE_SCOPE, aud: GOOGLE_TOKEN_URL, iat: now, exp: now + 3600 }));
  const signature = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned)));

  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${base64url(signature)}`,
    }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.access_token) {
    const why = data?.error_description ?? data?.error ?? `HTTP ${res.status}`;
    throw new SyncError(`Google refused the service account key: ${why}`);
  }
  return data.access_token as string;
}

// ------------------------------------------------------------
// Google Calendar API
// ------------------------------------------------------------
async function google<T>(token: string, method: string, path: string, body?: unknown): Promise<T> {
  for (let attempt = 0;; attempt++) {
    const res = await fetch(GOOGLE_API + path, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    // deno-lint-ignore no-explicit-any
    let data: any = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (res.ok) return data as T;

    const reason: string = data?.error?.errors?.[0]?.reason ?? "";
    const busy = res.status === 429 || res.status >= 500 || (res.status === 403 && /rateLimitExceeded/i.test(reason));
    if (busy && attempt < 2) {
      await sleep(800 * (attempt + 1));
      continue;
    }
    throw new GoogleError(res.status, data?.error?.message ?? `HTTP ${res.status}`, reason);
  }
}

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Our events from the day before the window onwards (other people's events are filtered out by Google). */
async function listOurs(token: string, calendarPath: string, windowStart: string): Promise<GoogleEvent[]> {
  const out: GoogleEvent[] = [];
  let pageToken = "";
  do {
    const q = new URLSearchParams({
      privateExtendedProperty: `mimicSource=${SOURCE}`,
      timeMin: `${addDays(windowStart, -1)}T00:00:00Z`,
      maxResults: "2500",
      showDeleted: "false",
      singleEvents: "false",
      fields: "nextPageToken,items(id,start,end,extendedProperties/private)",
    });
    if (pageToken) q.set("pageToken", pageToken);
    const page = await google<{ items?: GoogleEvent[]; nextPageToken?: string }>(token, "GET", `${calendarPath}?${q}`);
    out.push(...(page.items ?? []));
    pageToken = page.nextPageToken ?? "";
  } while (pageToken);
  return out;
}

/** True when the event ends inside the window: only those may be deleted. */
function endsInWindow(e: GoogleEvent, windowStart: string): boolean {
  if (e.end?.date) return e.end.date > windowStart; // all-day: the end date is exclusive
  if (e.end?.dateTime) return e.end.dateTime.slice(0, 10) >= windowStart;
  return false;
}

// ------------------------------------------------------------
// One run
// ------------------------------------------------------------
async function sync(begin: Begin, started: number): Promise<Outcome> {
  const calendarId = env("GCAL_CALENDAR_ID");
  const rawKey = env("GOOGLE_SERVICE_ACCOUNT_JSON");
  const missing = [calendarId ? "" : "GCAL_CALENDAR_ID", rawKey ? "" : "GOOGLE_SERVICE_ACCOUNT_JSON"].filter(Boolean);
  if (missing.length) throw new SyncError(`missing Edge Function secret: ${missing.join(", ")}`);

  let account: { client_email?: string; private_key?: string };
  try {
    account = JSON.parse(rawKey);
  } catch {
    throw new SyncError("GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON (paste the whole key file, unchanged)");
  }
  if (!account?.client_email || !account?.private_key) {
    throw new SyncError("GOOGLE_SERVICE_ACCOUNT_JSON has no client_email / private_key (is it the service account key file?)");
  }

  const windowStart = begin.window_start ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(windowStart)) throw new SyncError("the database sent no window start");
  const desired = begin.events ?? [];

  const token = await accessToken(account.client_email, account.private_key);
  const calendarPath = `/calendars/${encodeURIComponent(calendarId)}/events`;

  let existing: GoogleEvent[];
  try {
    existing = await listOurs(token, calendarPath, windowStart);
  } catch (e) {
    if (e instanceof GoogleError && e.status === 404) {
      throw new SyncError(`calendar not found: check GCAL_CALENDAR_ID and that the calendar is shared with ${account.client_email}`);
    }
    if (e instanceof GoogleError && e.status === 403) {
      throw new SyncError(`Google refused access to the calendar (${e.message}): share it with ${account.client_email} and enable the Google Calendar API in the Google Cloud project`);
    }
    throw e;
  }

  const byAbsence = new Map<string, GoogleEvent[]>();
  for (const e of existing) {
    const id = e.extendedProperties?.private?.mimicId;
    if (!id) continue;
    const list = byAbsence.get(id);
    if (list) list.push(e);
    else byAbsence.set(id, [e]);
  }

  const withMarks = (d: Desired) => ({
    ...d.event,
    extendedProperties: { private: { mimicSource: SOURCE, mimicId: d.id, mimicHash: d.hash } },
  });
  const remove = (eventId: string) => async () => {
    try {
      await google(token, "DELETE", `${calendarPath}/${encodeURIComponent(eventId)}`);
    } catch (e) {
      if (!(e instanceof GoogleError && (e.status === 404 || e.status === 410))) throw e; // already gone
    }
  };

  type Kind = "inserted" | "updated" | "deleted";
  const deletes: { kind: Kind; run: () => Promise<void> }[] = [];
  const updates: { kind: Kind; run: () => Promise<void> }[] = [];
  const inserts: { kind: Kind; run: () => Promise<void> }[] = [];

  const wanted = new Set<string>();
  for (const d of desired) {
    wanted.add(d.id);
    const [keep, ...duplicates] = byAbsence.get(d.id) ?? [];
    for (const dup of duplicates) deletes.push({ kind: "deleted", run: remove(dup.id) });
    if (!keep) {
      inserts.push({ kind: "inserted", run: async () => void (await google(token, "POST", calendarPath, withMarks(d))) });
    } else if (keep.extendedProperties?.private?.mimicHash !== d.hash) {
      updates.push({
        kind: "updated",
        run: async () => void (await google(token, "PUT", `${calendarPath}/${encodeURIComponent(keep.id)}`, withMarks(d))),
      });
    }
  }
  for (const [absenceId, list] of byAbsence) {
    if (wanted.has(absenceId)) continue;
    for (const e of list) {
      if (endsInWindow(e, windowStart)) deletes.push({ kind: "deleted", run: remove(e.id) });
    }
  }

  const ops = [...deletes, ...updates, ...inserts];
  const limit = Math.min(ops.length, MAX_WRITES);
  const done: Record<Kind, number> = { inserted: 0, updated: 0, deleted: 0 };
  let next = 0;
  let errors = 0;
  let firstError = "";
  let stop = false;

  const worker = async () => {
    while (!stop && Date.now() - started < BUDGET_MS) {
      const i = next++;
      if (i >= limit) return;
      try {
        await ops[i].run();
        done[ops[i].kind]++;
      } catch (e) {
        errors++;
        const message = e instanceof Error ? e.message : String(e);
        if (!firstError) firstError = message;
        // no right to write (or the key stopped working): the other writes would fail the same way
        if (e instanceof GoogleError && (e.status === 401 || e.status === 403)) stop = true;
      }
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));

  const processed = done.inserted + done.updated + done.deleted + errors;
  const detail: Record<string, unknown> = {
    ...done,
    expected: desired.length,
    found: existing.length,
    left: ops.length - processed,
    ms: Date.now() - started,
  };
  if (errors > 0) {
    detail.errors = errors;
    detail.error = /writer access|forbidden/i.test(firstError)
      ? `Google refused to write (${firstError}): share the calendar with ${account.client_email} with "Make changes to events"`
      : `Google: ${firstError}`;
  }
  return { ok: errors === 0, partial: errors === 0 && processed < ops.length, detail };
}

// ------------------------------------------------------------
// Entry point
// ------------------------------------------------------------
Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
  const started = Date.now();

  let begin: Begin;
  try {
    begin = await rpc<Begin>("gcal_sync_begin", {});
  } catch (e) {
    // the database cannot be told: the answer stays in pg_net's response for gcal_sync_tick()
    console.error("gcal-sync:", e instanceof Error ? e.message : e);
    return json({ ok: false, error: e instanceof Error ? e.message : "database call failed" }, 500);
  }
  if (!begin?.run || !begin.token) return json({ ok: true, run: false });

  let outcome: Outcome;
  try {
    outcome = await sync(begin, started);
  } catch (e) {
    const message = e instanceof SyncError
      ? e.message
      : e instanceof GoogleError
      ? `Google: ${e.message}`
      : `unexpected: ${e instanceof Error ? e.message : String(e)}`;
    outcome = { ok: false, partial: false, detail: { error: message, ms: Date.now() - started } };
  }
  // counts and messages only: no names in the logs
  console.log("gcal-sync:", JSON.stringify(outcome.detail));

  try {
    await rpc<boolean>("gcal_sync_finish", {
      p_token: begin.token,
      p_ok: outcome.ok,
      p_partial: outcome.partial,
      p_fingerprint: begin.fingerprint ?? null,
      p_detail: outcome.detail,
    });
  } catch (e) {
    console.error("gcal-sync:", e instanceof Error ? e.message : e);
    return json({ ok: false, error: e instanceof Error ? e.message : "database call failed" }, 500);
  }
  return json({ ok: outcome.ok, run: true });
});
