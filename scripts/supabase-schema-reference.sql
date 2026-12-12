-- ============================================================
-- MiMic Lab Manager — Schema reference (disaster recovery)
-- ============================================================
-- PURPOSE: recreate all lab tables on a FRESH Supabase project if the
-- current one is ever lost. Written from the app's data layer in July 2026,
-- then REALIGNED on 27 September 2026 against the live database dumped with
-- supabase-inspect.sql — so the DDL below is what production actually has.
--
-- DRIFT CHECK: re-run supabase-inspect.sql (read only) after any change made
-- from the dashboard and compare. The July version had drifted badly: most
-- text columns are NOT NULL DEFAULT '' in production, the instrument and
-- maintenance dates are real `date` columns, maintenance_logs has a CHECK and
-- an ON DELETE CASCADE foreign key, projects has a status CHECK — none of it
-- was in the repo, and three of those only surfaced as failed imports
-- (lab_users_role_check, reagents.expiry_date, instruments.description).
--
-- Full recovery procedure:
--   1. Run this script                       (tables)
--   2. Run supabase-booking-settings.sql     (app_settings + half hours)
--        [supabase-rls-policies.sql is SUPERSEDED — do NOT run it]
--   3. Run supabase-security-hardening.sql   (membership gate & co.)
--   4. Run supabase-reagent-stock-rpc.sql    (atomic stock RPC)
--   5. Run supabase-user-profile-fields.sql  (profile fields + alumni)
--   6. Run supabase-absences.sql             (absences table + policy)
--   7. Run supabase-site-analytics.sql       (page_views + site_stats)
--        then supabase-page-views-retention.sql (retention 13 months,
--        ts server-side, select admin-only)
--   8. Run supabase-2026-09-roles.sql        (lab_users role/affiliation CHECK
--        aligned with UserRole — the live DB had an older, narrower list)
--   9. Run supabase-2026-09-cryo-storage.sql (storage_units.rack_labels)
--  10. Schema-only migrations (columns, data backfills; they define no
--      function or policy that a later script must keep — booking-policy's
--      trigger is deliberately superseded in 11 and 12):
--      supabase-2026-09-storage-boxes.sql     (storage_boxes + box_id)
--      then supabase-2026-09-instrument-icons.sql (types & icons)
--      then supabase-2026-09-booking-policy.sql  (booking_policy column + trigger v1)
--      then supabase-2026-09-fields.sql           (room codes, lot/owner/notes…)
--      then supabase-2026-09-shelf.sql            (reagents.shelf, 1 = top)
--      then supabase-2026-09-door.sql             (door side, double-door units)
--      then supabase-2026-09-cryo-cells.sql       (cryo_vials.cells + backfill)
--  11. Run supabase-2026-09-tighten.sql      (auth.uid identity, WITH CHECK,
--        approval triggers, CHECK constraints)
--      then supabase-2026-09-fix-assessment.sql (role matrix lab_can v1,
--        booking managers, enforce_booking_policy v2 with certification,
--        stock RPC v3)
--  12. Function/policy migrations that BUILD ON 11 — each one redefines
--      something 11 created, so they must come after it, in this order:
--      supabase-2026-09-reagent-kind.sql      (kind/derived_from/responsibles,
--        can_access_stock, protect_reagent_fields v1, stock RPC v4,
--        prepare_working_solution v1)
--      then supabase-2026-09-review-stefania.sql  (reagent boxes, shelves, cryo owners — data only)
--      then supabase-2026-09-beta-round1.sql      (no max on imported stock, antibodies,
--        cryo_vials_delete for manage_cryo, lab_can v2: approve_orders PI/admin)
--      then supabase-2026-09-booking-rules.sql    (bookings.status, DROPS bookings_no_overlap,
--        enforce_booking_policy v3: peak capacity, rules per user group, approvals,
--        bookings_update/delete with instrument responsible)
--      then supabase-2026-09-beta-round2.sql      (wishlist_items_delete own pending,
--        protect_reagent_fields v3: INSERT + current_stock guard, stock RPC v5 /
--        prepare v2 with transaction flag, app_settings 'cell_types')
--      then supabase-2026-09-history.sql          (row_history + trigger on 15 tables,
--        restore RPCs, db_snapshots + pg_cron nightly job; needs pg_cron enabled)
--      then supabase-2026-09-backup-reader.sql    (backup_export() + read-only role
--        backup_reader for the weekly encrypted copy made by GitHub Actions in
--        the private repo ringo977/mimic-backups; it prints a NEW password →
--        update that repo's secret SUPABASE_DB_URL afterwards)
--      then supabase-2026-09-consolidation.sql   (29/09 assessment: no self-restore of
--        lab_users, is_lab_approver needs aal2, one vial per slot as DEFERRABLE
--        EXCLUDE constraints cryo_vials_slot_{box,legacy}_excl, server-side
--        absence auto-approval check, atomic restore_backup(jsonb) used by
--        Admin → Backup → Restore Database — re-run it after 29/09 pm: it
--        replaces the earlier partial unique indexes so a restore can free an
--        occupied slot or swap two vials; checked once at commit)
--      then supabase-2026-09-booking-series.sql  (bookings.series_id + book_series() RPC:
--        multi-day bookings as one transaction; SECURITY INVOKER, RLS + policy trigger per row)
--      then supabase-2026-10-beta-round4.sql     (14/10 tester feedback: book_series v2
--        with hours per day (drops the v1 signature); absence_auto_approve_ok v2 —
--        days off chained with adjacent own leave; adjust_reagent_stock v6 —
--        responsibles may restock; lab_users.favorite_instrument_ids)
--      then supabase-2026-10-beta-round4b.sql    (lab_can re-asserted at v2 — the
--        external-PhD widening was withdrawn; record_row_history v2 ignores
--        favourites-only updates of lab_users)
--      then supabase-2026-10-census-stefania.sql (data only: Stefania's physical
--        count of 19/10 — 120 consumable quantities/units/expiries, owners of
--        the −80 °C box, 6 vials removed, 8 added. Only needed when restoring
--        from a backup older than that date; a later backup already has it)
--      then supabase-2026-10-self-signup.sql     (lab_users_insert v2 — supervisors
--        add msc/guest rows; lab_signup_codes + guard trigger on auth.users so
--        "Create account" on the login page works only for a registered e-mail
--        with its code; lab_signup_precheck(); auth account deleted when a
--        member is deleted or archived as alumni. Needs dashboard: sign-ups ON,
--        confirm e-mail OFF)
--      then supabase-2026-10-sw-half-day.sql     (absence_auto_approve_ok v3 with
--        start_hour: half-day smart working weighs 0.5 on the monthly cap;
--        protect_absence_status passes NEW.start_hour)
--      then supabase-2026-10-wishlist-roles.sql  (lab_can v4: approve_orders is
--        role admin/pi only — the Admin flag no longer grants it — and the new
--        handle_orders for the MiMic lab_manager; is_lab_order_handler();
--        protect_wishlist_status v2 (v3 in 2026-11-wishlist-deferred) lets handlers do approved→ordered→delivered;
--        wishlist_items_update v3)
--      then supabase-2026-10-lab-assistant.sql   (affiliation Biomech; every
--        non-MiMic member = MiMic msc server-side: lab_can v5, is_lab_admin v3
--        (+ MiMic lab_manager/project_manager), is_booking_manager v2,
--        lab_can_upload_manuals v2, lab_can_add_students/members v2;
--        instruments.certification_id + protect_instrument_fields v2; hoods
--        renamed "Biosafety hood" with two shared certifications
--        biosafety-hood-evooc / biosafety-hood; enforce_booking_policy v4 and
--        bookings_update/delete v3 (instrument responsible = manager of its
--        bookings); lab_is_pi_or_admin, lab_can_grant_training(kind),
--        lab_can_grant_certification(id), lab_is_granter; protect_lab_user_fields
--        v3 + lab_users_update v3 so PhD+ mark the microfab training, Lab
--        Manager+ the bio training, responsibles grant their certification)
--      then supabase-2026-10-biomimx.sql        (affiliation BiomimX in the CHECK;
--        lab_effective_role(affiliation, role): MiMic → role, BiomimX → phd,
--        else msc, used by lab_can v6, is_lab_admin v4, is_booking_manager v3,
--        lab_can_upload_manuals v3, can_access_stock v3, add_students/members
--        v3, lab_is_pi_or_admin v2, lab_can_grant_training v2,
--        enforce_booking_policy v5)
--      then supabase-2026-10-absences-mimic-only.sql (lab_can_request_absences();
--        absences_insert v3: only MiMic Lab members, not msc/guest, file
--        absence requests — other affiliations just see the calendar)
--      then supabase-2026-10-students-withdraw.sql (reagents.open_to_students;
--        protect_reagent_fields v3; adjust_reagent_stock v7: MSc / externals
--        withdraw from the items flagged open, guests never;
--        set_reagent_open_to_students(id, open) RPC for managers / responsibles;
--        reagents_update v2: responsibles edit their items' record)
--      then supabase-2026-11-granters-staff-only.sql (lab_can_grant_training v3,
--        lab_can_grant_certification v2, lab_is_granter v2: trainings and
--        certifications granted by Researcher / Lab Manager / Project Manager /
--        PI / Admin only — no more PhD, post-doc or instrument responsible)
--      then supabase-2026-11-affiliations-thlab-attic.sql (affiliations Th-Lab,
--        ATTiC in the CHECK — externals, = MSc permissions)
--      then supabase-2026-11-cert-responsibles-own-instruments.sql
--        (lab_can_grant_certification v4: LM / PM / PI / Admin any certification,
--        Post-Doc / Researcher only for the instruments they are responsible for)
--      then supabase-2026-11-granter-responsibles.sql (lab_is_granter v3: the
--        lab_users row is writable also by a Post-Doc / Researcher responsible of
--        an instrument — without it their certification UPDATE touched 0 rows)
--      then supabase-2026-11-closure-days.sql (Politecnico closure days:
--        app_settings 'closures' = { periods: [{start, end, label}] },
--        lab_closure_on(date), trigger bookings_enforce_closures — no booking
--        on a closure day except by booking managers; seeds 7–8 Dec 2026 and
--        24 Dec 2026 – 6 Jan 2027)
--      then supabase-2026-11-email-digest.sql (e-mail recap at 07/13/19 Rome via
--        pg_cron 'mimic-digest' + pg_net → Brevo: lab_users.digest_opt_out,
--        app_settings 'digest', digest_log, digest_* functions,
--        set_my_digest_opt_out / digest_preview_me / digest_send_me RPCs.
--        Needs pg_cron + pg_net enabled and the Brevo key in Vault as
--        'brevo_api_key': SELECT vault.create_secret('xkeysib-…', 'brevo_api_key');
--      then supabase-2026-11-secondary-antibodies.sql (reagents.antibody jsonb
--        {host,target,isotype,fluorophore}; backfill from the "[Host · Ig · AF-xxx]"
--        name suffix — only on an existing inventory, harmless on a fresh one),
--        then supabase-2026-11-antibodies-primaries.sql (kind primary/secondary/dye/facs,
--        antigen, clone; backfill of primaries and dyes from the same suffixes).
--      then supabase-2026-11-wishlist-motivation.sql (wishlist_items.project /
--        motivation / discussed_with_pi; digest_build shows them).
--      then supabase-2026-11-wishlist-deferred.sql (status 'deferred' + pi_comment;
--        protect_wishlist_status v3: requester may resubmit deferred → pending).
--        sender mimiclab.polimi@gmail.com verified on Brevo — no DNS needed)
--      then supabase-2026-12-gcal-absences.sql (approved absences / smart working
--        on a Google calendar, one way: gcal_sync_state, gcal_desired_events,
--        gcal_sync_begin / gcal_sync_finish (service role), gcal_sync_tick on
--        pg_cron 'mimic-gcal-sync' every minute → pg_net → Edge Function
--        gcal-sync (supabase/functions/gcal-sync, deployed with Verify JWT off).
--        Needs the Edge Function secrets GOOGLE_SERVICE_ACCOUNT_JSON and
--        GCAL_CALENDAR_ID, and the new project's URL in gcal_sync_state.function_url.
--        Check: SELECT * FROM gcal_sync_status();)
--      then supabase-2026-09-data-api-grants.sql (LAST. A project created after
--        30 May 2026 grants nothing on new public tables, so the Data API
--        answers "permission denied" despite correct RLS. Restores the old
--        grants and re-closes history_meta. Also run it once on production
--        before 30 Oct 2026, when that default reaches existing projects.)
--      Running 11 after any of these would silently restore the older
--      enforce_booking_policy (no capacity check, while the EXCLUDE
--      constraint is already gone), lab_can v1 and stock RPC v3.
--  13. Create the 'manuals' storage bucket (Storage → New bucket),
--      leaving "Public bucket" OFF (files are served via signed URLs).
--      Do NOT apply any dashboard policy template to it: the bucket
--      policies come from the tighten script. If a stray "…_all TO public"
--      policy appears, run supabase-2026-09-storage-cleanup.sql. Then
--      confirm with supabase-inspect.sql (storage policies block) that only
--      the four manuals_bucket_* policies exist.
--  14. Recreate auth users (Authentication → Add user) and update
--      NEXT_PUBLIC_SUPABASE_URL / _ANON_KEY in the deploy environments
--  14b. Bootstrap the first admin row in lab_users (SQL template at the end
--      of this file), log in, enrol TOTP — without it Restore is refused
--  14c. Re-run the RLS check block at the end of this file: it must print
--      "RLS enabled on every table in public."
--  15. Lab app → Admin → Backup → Restore Database (JSON) + Restore PDFs
--  16. Dashboard → Authentication: sign-ups OFF, confirm email ON,
--      secure email change ON, min password length 8 + requirements
-- ============================================================

-- ============================================================
-- Tables — mirrored from the live database on 27 September 2026
-- (dumped with supabase-inspect.sql). Column order, types, NOT NULL
-- and defaults are the live ones: the app relies on the empty-string
-- defaults, and several date columns really are `date`, not text.
-- Constraints marked with a script name are (re)created by that script
-- too; they are listed here so a fresh project matches production.
-- ============================================================

CREATE TABLE IF NOT EXISTS lab_users (
  id                      text PRIMARY KEY,
  email                   text NOT NULL UNIQUE,
  name                    text NOT NULL,
  role                    text NOT NULL,
  certifications          text[] DEFAULT '{}'::text[],
  projects                text[] DEFAULT '{}'::text[],
  created_at              timestamptz DEFAULT now(),
  affiliation             text NOT NULL DEFAULT 'External'::text,
  is_admin                boolean NOT NULL DEFAULT false,
  status                  text NOT NULL DEFAULT 'active'::text,
  person_code             text,
  supervisor_id           text,
  start_date              text,
  end_date                text,
  training_microfab_done  boolean NOT NULL DEFAULT false,
  training_microfab_date  text,
  training_bio_done       boolean NOT NULL DEFAULT false,
  training_bio_date       text,
  abbreviation            text,
  auth_user_id            uuid,   -- linked auth.users.id (tighten.sql)
  certified_at            jsonb,   -- { certificationId: YYYY-MM-DD } training dates
  favorite_instrument_ids text[] NOT NULL DEFAULT '{}'::text[],   -- 2026-10-beta-round4.sql: own favourites (self-editable)
  digest_opt_out boolean NOT NULL DEFAULT false,                  -- 2026-11-email-digest.sql: own e-mail recap opt-out (RPC)
  CONSTRAINT lab_users_affiliation_check
    CHECK ((affiliation = ANY (ARRAY['MiMic Lab'::text, 'DEIB'::text, 'POLIMI'::text, 'Biomech'::text, 'BiomimX'::text, 'Th-Lab'::text, 'ATTiC'::text, 'External'::text]))),   -- 2026-11-affiliations-thlab-attic.sql
  CONSTRAINT lab_users_role_check
    CHECK ((role = ANY (ARRAY['admin'::text, 'pi'::text, 'researcher'::text, 'lab_manager'::text, 'project_manager'::text, 'postdoc'::text, 'phd'::text, 'msc'::text, 'guest'::text]))),   -- 2026-09-roles.sql
  CONSTRAINT lab_users_status_check
    CHECK ((status = ANY (ARRAY['active'::text, 'alumni'::text])))   -- user-profile-fields.sql
);

CREATE TABLE IF NOT EXISTS locations (
  id         text PRIMARY KEY,
  name       text NOT NULL,
  building   text,
  floor      text,
  notes      text,
  room_code  text   -- Polimi room code, e.g. MIA0306005025a
);

CREATE TABLE IF NOT EXISTS instruments (
  id                         text PRIMARY KEY,
  name                       text NOT NULL,
  category                   text NOT NULL,
  location                   text NOT NULL DEFAULT ''::text,   -- stale copy of the name — read location_id instead
  location_id                text,
  requires_certification     boolean NOT NULL DEFAULT false,
  certification_id           text,   -- 2026-10-lab-assistant.sql: shared certification (e.g. biosafety-hood-evooc); NULL = the instrument's own id
  description                text NOT NULL DEFAULT ''::text,
  icon                       text NOT NULL DEFAULT ''::text,
  serial_number              text,
  manufacturer               text,
  model                      text,
  purchase_date              date,
  commission_date            date,
  maintenance_period_months  integer,
  last_maintenance_date      date,
  next_maintenance_date      date,
  booking_policy             jsonb,   -- fixed slots / weekly quota (2026-09-booking-policy.sql)
  responsible_user_id        text   -- lab_users.id of whoever looks after it
);

CREATE TABLE IF NOT EXISTS maintenance_logs (
  id             text PRIMARY KEY,
  instrument_id  text NOT NULL,
  date           date NOT NULL,
  type           text NOT NULL,
  description    text NOT NULL,
  performed_by   text NOT NULL,
  cost           numeric,
  notes          text,
  created_at     timestamptz DEFAULT now(),
  CONSTRAINT maintenance_logs_instrument_id_fkey
    FOREIGN KEY (instrument_id) REFERENCES instruments(id) ON DELETE CASCADE,
  CONSTRAINT maintenance_logs_type_check
    CHECK ((type = ANY (ARRAY['scheduled'::text, 'repair'::text, 'calibration'::text, 'inspection'::text])))
);

CREATE TABLE IF NOT EXISTS projects (
  id           text PRIMARY KEY,
  name         text NOT NULL,
  description  text NOT NULL DEFAULT ''::text,
  status       text NOT NULL DEFAULT 'active'::text,
  CONSTRAINT projects_status_check
    CHECK ((status = ANY (ARRAY['active'::text, 'completed'::text])))
);

CREATE TABLE IF NOT EXISTS certifications (
  id             text PRIMARY KEY,
  name           text NOT NULL,
  instrument_id  text,
  description    text NOT NULL DEFAULT ''::text
);

CREATE TABLE IF NOT EXISTS storage_units (
  id              text PRIMARY KEY,
  name            text NOT NULL,
  type            text NOT NULL,
  temperature     text NOT NULL DEFAULT ''::text,
  model           text NOT NULL DEFAULT ''::text,
  location        text NOT NULL DEFAULT ''::text,   -- stale copy of the name — read location_id instead
  location_id     text,
  num_racks       integer,
  boxes_per_rack  integer,
  grid_rows       integer,
  grid_cols       integer,
  num_shelves     integer,
  num_doors       integer,
  rack_labels     jsonb   -- [{label,color}] per rack (2026-09-cryo-storage.sql)
);

-- Boxes inside a unit: each has its own grid, so a −80 shelf box (9×9) and a
-- dewar box (5×5) coexist. See supabase-2026-09-storage-boxes.sql.
CREATE TABLE IF NOT EXISTS storage_boxes (
  id               text PRIMARY KEY,
  storage_unit_id  text NOT NULL,
  rack             integer,
  shelf            integer,
  number           integer NOT NULL DEFAULT 1,
  label            text NOT NULL,
  grid_rows        integer NOT NULL DEFAULT 1,
  grid_cols        integer NOT NULL DEFAULT 1,
  notes            text,
  door             text,      -- 'left' | 'right' in double-door units (2026-09-door.sql)
  CONSTRAINT storage_boxes_door_check
    CHECK (door IN ('left', 'right'))
);

CREATE TABLE IF NOT EXISTS reagents (
  id               text PRIMARY KEY,
  name             text NOT NULL,
  category         text NOT NULL DEFAULT ''::text,
  current_stock    numeric NOT NULL DEFAULT 0,
  max_stock        numeric NOT NULL DEFAULT 0,
  unit             text NOT NULL DEFAULT ''::text,
  expiry_date      text NOT NULL DEFAULT ''::text,
  location         text NOT NULL DEFAULT ''::text,   -- unit · sublocation, still free text
  storage_unit_id  text,
  supplier         text NOT NULL DEFAULT ''::text,
  catalog_number   text NOT NULL DEFAULT ''::text,
  alert_threshold  numeric NOT NULL DEFAULT 0,
  box_id           text,
  lot              text,
  owner            text,   -- who bought it (free text: may be an alumnus)
  notes            text,
  shelf            integer,   -- 1 = top shelf; NULL → inherits storage_boxes.shelf via box_id
  door             text,      -- 'left' | 'right' in double-door units; NULL → inherits the box's
  kind             text NOT NULL DEFAULT 'item'::text,   -- stock | working | item (2026-09-reagent-kind.sql)
  derived_from_id  text,      -- working solution → its stock (FK reagents.id ON DELETE SET NULL)
  responsible_user_ids text[] NOT NULL DEFAULT '{}'::text[],   -- stock → lab_users.id[]
  open_to_students    boolean NOT NULL DEFAULT false,   -- 2026-10-students-withdraw.sql: MSc / externals may withdraw (PDMS, resins)
  antibody            jsonb,   -- 2026-11-secondary-antibodies.sql + antibodies-primaries.sql: {kind,host,target,isotype,fluorophore,antigen,clone}; band derived client-side (lib/antibodies.ts)
  CONSTRAINT reagents_door_check
    CHECK (door IN ('left', 'right')),   -- 2026-09-door.sql
  CONSTRAINT reagents_kind_check
    CHECK (kind IN ('stock', 'working', 'item')),   -- 2026-09-reagent-kind.sql
  CONSTRAINT reagents_stock_check
    CHECK ((current_stock >= (0)::numeric))   -- 2026-09-tighten.sql
);

CREATE TABLE IF NOT EXISTS bookings (
  id             text PRIMARY KEY,
  instrument_id  text NOT NULL,
  user_id        text NOT NULL,
  user_name      text NOT NULL DEFAULT ''::text,
  date           text NOT NULL,
  start_hour     numeric(4,2) NOT NULL,
  end_hour       numeric(4,2) NOT NULL,
  notes          text NOT NULL DEFAULT ''::text,
  created_at     text NOT NULL DEFAULT ''::text,
  status         text NOT NULL DEFAULT 'confirmed',   -- 2026-09-booking-rules.sql: 'confirmed' | 'pending' (extra hours awaiting authorization)
  series_id      text,                                -- 2026-09-booking-series.sql: multi-day booking (one row per day, same series_id)
  CONSTRAINT bookings_hours_check
    CHECK ((end_hour > start_hour)),  -- 2026-09-tighten.sql
  CONSTRAINT bookings_status_check
    CHECK (status IN ('confirmed', 'pending'))
  -- bookings_no_overlap (EXCLUDE gist, 1 seat) was added by supabase-security-hardening.sql and
  -- DROPPED by supabase-2026-09-booking-rules.sql: overlaps are now checked by the trigger
  -- enforce_booking_policy() against booking_policy->>'capacity' (default 1) under an advisory lock.
);

CREATE TABLE IF NOT EXISTS cryo_vials (
  id               text PRIMARY KEY,
  cell_line        text NOT NULL,
  passage          integer NOT NULL DEFAULT 0,
  date             text NOT NULL DEFAULT ''::text,
  user_id          text NOT NULL,
  user_name        text NOT NULL DEFAULT ''::text,
  storage_unit_id  text NOT NULL,
  rack             integer NOT NULL DEFAULT 0,   -- legacy rack/box/row/col: kept in sync, box_id wins
  box              integer NOT NULL DEFAULT 0,
  row              integer NOT NULL DEFAULT 0,
  col              integer NOT NULL DEFAULT 0,
  notes            text NOT NULL DEFAULT ''::text,
  box_id           text,
  cells            numeric   -- cells per vial, absolute (1.25M → 1250000); 2026-09-cryo-cells.sql
);

CREATE TABLE IF NOT EXISTS wishlist_items (
  id                          text PRIMARY KEY,
  name                        text NOT NULL,
  type                        text NOT NULL DEFAULT 'reagent'::text,
  catalog_number              text NOT NULL DEFAULT ''::text,
  supplier                    text NOT NULL DEFAULT ''::text,
  estimated_cost              numeric NOT NULL DEFAULT 0,
  quantity                    integer NOT NULL DEFAULT 1,
  urgency                     text NOT NULL DEFAULT 'low'::text,
  requested_by                text NOT NULL,
  requested_by_name           text NOT NULL DEFAULT ''::text,
  status                      text NOT NULL DEFAULT 'pending'::text,
  approved_by                 text,
  delivered_at                text,
  stocked_to_reagent_id       text,
  stocked_to_storage_unit_id  text,
  notes                       text NOT NULL DEFAULT ''::text,
  timestamp                   text NOT NULL DEFAULT ''::text,
  project                     text NOT NULL DEFAULT ''::text,     -- 2026-11-wishlist-motivation.sql
  motivation                  text NOT NULL DEFAULT ''::text,     -- 2026-11-wishlist-motivation.sql
  discussed_with_pi           boolean NOT NULL DEFAULT false,     -- 2026-11-wishlist-motivation.sql
  pi_comment                  text NOT NULL DEFAULT ''::text      -- 2026-11-wishlist-deferred.sql: PI question (status 'deferred')
);

CREATE TABLE IF NOT EXISTS log_entries (
  id         text PRIMARY KEY,
  timestamp  text NOT NULL DEFAULT ''::text,
  user_id    text NOT NULL,
  user_name  text NOT NULL DEFAULT ''::text,
  action     text NOT NULL DEFAULT ''::text,
  category   text NOT NULL DEFAULT ''::text,
  details    text NOT NULL DEFAULT ''::text
);

CREATE TABLE IF NOT EXISTS manuals (
  id            text PRIMARY KEY,
  title         text NOT NULL,
  category      text NOT NULL DEFAULT 'manual'::text,
  instrument    text,
  description   text NOT NULL DEFAULT ''::text,
  last_updated  text NOT NULL DEFAULT ''::text,
  uploaded_by   text NOT NULL DEFAULT ''::text,
  file_name     text,
  file_url      text,
  owner_id      text   -- uploader's lab_users.id (tighten.sql §14)
);

-- Indexes created by supabase-2026-09-storage-boxes.sql (listed for completeness)
CREATE INDEX IF NOT EXISTS cryo_vials_box_idx ON public.cryo_vials USING btree (box_id);
CREATE INDEX IF NOT EXISTS storage_boxes_unit_idx ON public.storage_boxes USING btree (storage_unit_id);

-- Not defined here, each has its own script (and matches it in production):
--   app_settings → supabase-booking-settings.sql (step 2)
--   absences     → supabase-absences.sql (step 6)
--   page_views   → supabase-site-analytics.sql (step 7)
--   digest_log   → supabase-2026-11-email-digest.sql (one row per recipient per recap; admins read)
-- No other table exists in the live public schema (18 in total).

-- ============================================================
-- Helper bootstrap — minimal versions of the RLS helper functions,
-- so the later scripts can reference them in their policies.
-- (supabase-security-hardening.sql and supabase-2026-09-tighten.sql
-- redefine them with the full logic; these exist only to break the
-- chicken-and-egg between table scripts and policy scripts.)
-- ============================================================
CREATE OR REPLACE FUNCTION is_lab_member()
RETURNS boolean LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM lab_users WHERE email = auth.jwt() ->> 'email');
$$;

CREATE OR REPLACE FUNCTION is_lab_admin()
RETURNS boolean LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM lab_users
    WHERE email = auth.jwt() ->> 'email'
      AND (is_admin = true OR role IN ('admin', 'pi'))
  );
$$;

-- ============================================================
-- Row Level Security — ON for every table defined here.
-- The policies come from the later scripts, but a table with RLS enabled
-- and no policy denies everything, which is the safe starting point. The
-- old supabase-rls-policies.sql (superseded, not part of the procedure)
-- used to be the only place that switched RLS on: a rebuild that skipped
-- it would have left these 14 tables wide open to the anon key.
-- ============================================================
ALTER TABLE lab_users        ENABLE ROW LEVEL SECURITY;
ALTER TABLE locations        ENABLE ROW LEVEL SECURITY;
ALTER TABLE instruments      ENABLE ROW LEVEL SECURITY;
ALTER TABLE maintenance_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE projects         ENABLE ROW LEVEL SECURITY;
ALTER TABLE certifications   ENABLE ROW LEVEL SECURITY;
ALTER TABLE storage_units    ENABLE ROW LEVEL SECURITY;
ALTER TABLE storage_boxes    ENABLE ROW LEVEL SECURITY;
ALTER TABLE reagents         ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookings         ENABLE ROW LEVEL SECURITY;
ALTER TABLE cryo_vials       ENABLE ROW LEVEL SECURITY;
ALTER TABLE wishlist_items   ENABLE ROW LEVEL SECURITY;
ALTER TABLE log_entries      ENABLE ROW LEVEL SECURITY;
ALTER TABLE manuals          ENABLE ROW LEVEL SECURITY;

-- Fail loudly if anything in public is still unprotected (also catches
-- tables created by hand from the dashboard later on: re-run this block
-- after the whole procedure as a final check).
DO $$
DECLARE
  open_tables text;
BEGIN
  SELECT string_agg(c.relname, ', ' ORDER BY c.relname) INTO open_tables
  FROM   pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE  n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity;
  IF open_tables IS NOT NULL THEN
    RAISE EXCEPTION 'Tables WITHOUT row level security: %', open_tables;
  END IF;
  RAISE NOTICE 'RLS enabled on every table in public.';
END $$;

-- ============================================================
-- First admin bootstrap (disaster recovery only)
-- ============================================================
-- On a fresh project lab_users is empty, so is_lab_admin() is false for
-- everybody and the app's Restore (which runs under RLS) is refused. Before
-- step 15 insert the row of the person doing the restore — with the SAME
-- email as their auth account (step 14). The trg_link_lab_user_auth
-- trigger links it at first login; the app then demands TOTP enrolment
-- (is_lab_admin requires MFA), after which the JSON restore works.
--
-- Use your REAL lab_users id, copied from the backup JSON ("lab_users" →
-- your row → "id"): the restore never touches the caller's own row (it is
-- filtered out by email), so whatever you insert here is what you will
-- have afterwards. With the real id there is nothing to clean up.
--
--   INSERT INTO lab_users (id, email, name, abbreviation, role, affiliation, is_admin, status)
--   VALUES ('<id from backup>', 'nome.cognome@polimi.it', 'Nome Cognome', 'NCO', 'pi', 'MiMic Lab', true, 'active')
--   ON CONFLICT (id) DO UPDATE SET is_admin = true, status = 'active';
--
-- Certifications / projects of that row can be re-entered from Admin →
-- Users after the restore (they are the only fields the import skips).

-- ============================================================
-- DONE. Continue with the other scripts (steps 2-15 in the header).
-- ============================================================
