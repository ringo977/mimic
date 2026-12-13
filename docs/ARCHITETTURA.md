# Architettura del sito

Fotografia del codice al 13/12/2026 (commit `a156e5c`). Per il dettaglio di ogni pagina, dei file di dati e del Lab Manager il riferimento resta [`MANUALE_SITO.md`](../MANUALE_SITO.md) (sezioni 4–13 e 16–26): questo documento serve a orientarsi in fretta.

**Come leggere le sigle**

- **[V]** verificato leggendo il codice o i file del repository il 13/12/2026.
- **[P]** provato eseguendo un comando il 13/12/2026 (è indicato quale).
- **[C]** da confermare: non si ricava dal repository, oppure non è stato riverificato.

---

## 1. In sintesi

- Il sito è un'applicazione Next.js 14 (App Router) esportata come file statici: `next.config.js` imposta `output: 'export'`, `trailingSlash: true` e `images.unoptimized: true`. **[V]**
- Non esistono route API, middleware né reindirizzamenti lato server: tutto ciò che è dinamico avviene nel browser. **[V]**
- Il build genera 32 pagine statiche in `out/` (305 file, 43 MB su disco). **[P]** `npm run build:polimi`
- Nello stesso progetto convivono due parti con regole diverse:
  - il **sito pubblico**, che legge i contenuti da `data/*.json` al momento del build;
  - il **Lab Manager** (`/lab`), che viene caricato solo nel browser e legge e scrive su Supabase. **[V]**

## 2. Cartelle

| Percorso | Contenuto | |
|---|---|---|
| `app/` | Pagine (una cartella per indirizzo), layout comune, `globals.css`, `sitemap.ts`, `robots.ts`, `icon.svg` | **[V]** |
| `components/` | Componenti del sito pubblico | **[V]** |
| `components/ui/` | `Button.tsx`, `Card.tsx`, `useDialogA11y.ts`: usati sia dal sito sia dal Lab Manager | **[V]** |
| `components/lab/` | Lab Manager: 25 file, circa 13.500 righe | **[V]** |
| `data/` | Sei file JSON dei contenuti pubblici, più `lab-data.ts` (tipi e regole del Lab Manager, 1.817 righe) | **[V]** |
| `lib/` | Funzioni condivise (elenco nella sezione 6) | **[V]** |
| `public/` | Immagini, video e `.htaccess`: **tutto** viene copiato in `out/` e pubblicato (31 MB) | **[V]** |
| `scripts/` | Pubblicazione, CI di GitLab, backup, 56 script SQL | **[V]** |
| `supabase/` | `config.toml` e la Edge Function `functions/gcal-sync/index.ts` (Deno, esclusa dal controllo dei tipi) | **[V]** |
| `.github/workflows/` | `deploy-github-pages.yml`, `keep-supabase-alive.yml` | **[V]** |
| `docs/` | Questi documenti e `policy-assenze.html` (bozza di luglio 2026) | **[V]** |

In locale esistono anche cartelle e file ignorati da git: `out/`, `.next/`, `node_modules/`, `assets-originals/`, `reference/`, `.gitlab-clone/`, `.claude/`, i file di credenziali `deploy.*.env`, `deploy.polimi.cert.pem`, `mimic passwd.txt`, `*.rtf`, e i file `ASSESSMENT_*.md`. **[V]** `.gitignore`

## 3. Pagine

Tutti gli indirizzi finiscono con `/` (`trailingSlash: true`): serve perché Apache trovi `/lab/index.html`. **[V]**

| Indirizzo | File | Da dove prende i contenuti | |
|---|---|---|---|
| `/` | `app/page.tsx` | Primi 3 topic di `research.json`, prime 3 news di `news.json`; i contatori di `Hero` da publications, team, grants, network (arrotondati per difetto al multiplo di 5) | **[V]** |
| `/team/` | `app/team/page.tsx` | `team.json`; `PICard` e `TeamCard` cercano le pubblicazioni di ogni persona in `publications.json` | **[V]** |
| `/research/` | `app/research/page.tsx` | `research.json` | **[V]** |
| `/research/<slug>/` | `app/research/[slug]/page.tsx` | `research.json` e `publications.json`. Una pagina per ogni `slug` (oggi 12), generata da `generateStaticParams` | **[V]** |
| `/technology-facilities/` | `app/technology-facilities/page.tsx` | Testi nel codice, galleria `FacilityGallery` | **[V]** |
| `/publications/` | `app/publications/page.tsx` + `PublicationsPageClient.tsx` | `publications.json`, `team.json` | **[V]** |
| `/grants/` | `app/grants/page.tsx` + `GrantsPageClient.tsx` | `grants.json` | **[V]** |
| `/news/` | `app/news/page.tsx` + `NewsPageClient.tsx` | `news.json` (filtro per tag) | **[V]** |
| `/network/` | `app/network/page.tsx` | `network.json`; mappa `NetworkMap` | **[V]** |
| `/contact/` | `app/contact/page.tsx` | Testi nel codice; mappa di Google caricata solo al clic; link a un modulo Microsoft Forms | **[V]** |
| `/join/` | `app/join/page.tsx` | Solo un rimando a `/contact/` (meta refresh), tenuto per i vecchi link | **[V]** |
| `/privacy/`, `/cookie-policy/` | `app/privacy/page.tsx`, `app/cookie-policy/page.tsx` | Testi nel codice | **[V]** |
| `/lab/` | `app/lab/page.tsx`, `app/lab/layout.tsx` | Lab Manager (sezione 8) | **[V]** |
| `/lab/reset-password/` | `app/lab/reset-password/page.tsx` | Pagina di reimpostazione della password | **[V]** |
| `/sitemap.xml`, `/robots.txt` | `app/sitemap.ts`, `app/robots.ts` | Generati al build; la sitemap elenca anche i topic di ricerca | **[V]** |
| pagina 404 | nessun file: è quella predefinita di Next (`out/404.html`) | In produzione però il server mostra la 404 di Apache | **[V]** file · **[C]** server, visto il 12/12/2026 |

**Schema ricorrente.** Dove serve interattività (filtri) la pagina è divisa in due: `page.tsx` resta un componente server ed esporta i metadati; `XxxPageClient.tsx` ha `'use client'` e contiene la parte interattiva. Una pagina `'use client'` non può esportare metadati. **[V]**

**Contenuti scritti nel codice.** Home (sezioni fisse), Technology, Contact, Privacy, Cookie Policy, voci del menu e del footer non stanno nei JSON: si modificano nei file `.tsx`. **[V]**

## 4. Layout comune

`app/layout.tsx` avvolge **tutte** le pagine, comprese quelle del Lab Manager. **[V]** Contiene, nell'ordine:

1. link "Skip to main content" per la tastiera;
2. dati strutturati schema.org dell'organizzazione (JSON-LD);
3. `GridBackground` (sfondo a griglia);
4. `Navbar`;
5. `<main id="main-content">` con la pagina;
6. `Footer` (che include `FooterLinks`);
7. `ScrollToTop`;
8. `CookieConsent`;
9. `SiteAnalytics`.

Nello stesso file ci sono i metadati comuni: titolo, descrizione, immagine social `/images/og-default.png`, verifica di Google Search Console, indirizzo canonico su `https://www.mimic.polimi.it`, e la regola che rende **non indicizzabili** i mirror (quando `basePath` non è vuoto oppure il build ha `FORCE_NOINDEX`). **[V]**

Le voci del menu sono scritte due volte, in `components/Navbar.tsx` e in `components/Footer.tsx`: aggiungere una pagina al menu significa toccare entrambi. **[V]**

## 5. CSS condiviso

Non ci sono fogli di stile per componente né CSS modules: lo stile è fatto con classi Tailwind scritte nei componenti. **[V]** I punti comuni sono tre.

**`tailwind.config.ts`** **[V]**
- Colori `polimi-*`: `blue-heritage` `#102C53` (colore principale), `bright-blue` `#4DC9FF`, `alpha-blue`, `beta-blue`, `binary-cyan`, `space-blue`, `photonic-azure`, `gray`, `black`, `white`.
- Caratteri: `font-manrope` (testo) e `font-frank` (titoli), caricati in `app/layout.tsx` con `next/font/google` (Manrope e Frank Ruhl Libre).
- Spaziatura `78` (78 px), usata dal contenitore.
- Tailwind cerca le classi solo in `app/`, `components/` e `pages/`: una classe scritta in `lib/` o `data/` non verrebbe generata.

**`app/globals.css`** (92 righe) **[V]**
- Stessi colori come variabili CSS (`--polimi-…`).
- Stili di base: `body`, titoli `h1`–`h6` (carattere e dimensioni), colore dei link `a`. Valgono ovunque, anche nel Lab Manager.
- `.container-polimi`: larghezza massima e margini laterali delle pagine pubbliche.
- `.text-balance`.
- `.mimic-map-tiles`: rende grigia la mappa della pagina Network.
- Regola di stampa `body.qr-printing`: stampa solo l'etichetta QR di un reagente (Lab Manager).
- Scorrimento morbido e colore della selezione.

**`leaflet/dist/leaflet.css`**, importato da `components/NetworkMap.tsx`. **[V]**

Livelli (`z-index`) in uso, da rispettare se si aggiungono elementi fissi. **[V]** ricontrollati il 13/12/2026

| Livello | Che cosa |
|---|---|
| 0 | Sfondo (`GridBackground`) |
| 40 | Barra di navigazione, `ScrollToTop` |
| 50 | Fascia superiore della barra di navigazione su schermo stretto; menu a tendina di `CiteButton` |
| 60 | Finestre del sito pubblico (`NewsCard`, `PICard`, `TeamCard`); schermata del Lab Manager (`LabApp`, `AuthShell`, caricamento in `LabContext`) |
| 61 | Barra in basso del Lab Manager su schermo stretto |
| 70 | Menu laterale del Lab Manager su schermo stretto |
| 80 | Finestre delle pagine del Lab Manager (la maggior parte) |
| 90 | Finestre che si aprono sopra le altre: `ConfirmDialog`, `HistoryPanel`, `ReagentQrModal`, `WithdrawVialModal`, due finestre in `LabApp` |
| 95 | Avviso di errore del Lab Manager (`LabContext`) |
| 100 | Avviso di conferma di `CiteButton` |
| 9999 | Banner dei cookie |
| 10000 | Link "Skip to main content" |

Dentro le singole pagine ci sono anche livelli bassi (1–30) per gli elementi sovrapposti dei calendari: valgono solo all'interno del loro riquadro.

## 6. JavaScript condiviso

**`lib/`** **[V]**

| File | A cosa serve | Usato da |
|---|---|---|
| `site-base-path.ts` | `siteBasePath`: prefisso degli indirizzi (vuoto in produzione, `/mimic` su GitHub Pages) | 16 file |
| `site-contacts.ts` | E-mail, LinkedIn e indirizzo del sito, in un punto solo | layout, footer, Team, Contact |
| `citations.ts` | Formati di citazione delle pubblicazioni | `CiteButton`, `PublicationCard`, pagina Publications |
| `supabase.ts` | Client Supabase | Lab Manager |
| `supabase-data.ts`, `supabase-users.ts`, `supabase-storage.ts` | Lettura e scrittura di dati, utenti e PDF | Lab Manager |
| `lab-auth.ts`, `lab-deeplink.ts`, `history.ts`, `backup.ts`, `csv.ts`, `antibodies.ts`, `reagent-consumption.ts` | Funzioni del Lab Manager | Lab Manager |

**Altri meccanismi comuni** **[V]**
- `components/ui/useDialogA11y.ts`: gestione di tastiera e focus per le finestre; lo usano 14 componenti, pubblici e del Lab Manager.
- Consenso ai cookie: `CookieConsent` salva la scelta nel browser sotto la chiave `mimic-cookie-consent` ed emette l'evento `mimic-consent-granted`; il link "Privacy Settings" del footer emette `open-cookie-settings` per riaprire il banner.
- Statistiche delle visite: `SiteAnalytics` registra una visita su Supabase solo se l'host è `www.mimic.polimi.it` o `mimic.polimi.it`, se la pagina non è sotto `/lab` e se c'è il consenso. In locale e sui mirror non registra nulla.
- Componenti caricati solo nel browser (`dynamic(..., { ssr: false })`): `LabApp`, `LabPasswordResetPage`, `NetworkMap`.

## 7. Componenti ripetuti

| Componente | Usato in | |
|---|---|---|
| `Navbar`, `Footer`, `GridBackground`, `ScrollToTop`, `CookieConsent`, `SiteAnalytics` | `app/layout.tsx`, quindi in ogni pagina | **[V]** |
| `ui/Button`, `ui/Card` | Home, Grants, Contact, e dentro `ResearchCard`, `PublicationCard`, `TeamCard`, `NewsCard` | **[V]** |
| `NewsCard` | Home (ultime 3) e News. Contiene i colori dei tag e la galleria | **[V]** |
| `ResearchCard` | Home (primi 3 topic) e Research | **[V]** |
| `PublicationCard` + `CiteButton` | Publications | **[V]** |
| `PICard`, `TeamCard` | Team | **[V]** |
| `Hero` | Home | **[V]** |
| `FacilityGallery` | Technology | **[V]** |
| `NetworkMap` | Network | **[V]** |
| `ClickToLoadMap` | Contact | **[V]** |
| `ContactForm` | Nessuna pagina: non è importato | **[V]** |

Le animazioni (`framer-motion`) sono in `Hero`, `ResearchCard`, `NewsCard`, `PublicationCard`, `PICard`, `TeamCard`, `ScrollToTop`. **[V]**

## 8. Lab Manager

- **Ingresso.** `app/lab/page.tsx` carica `components/lab/LabApp.tsx` solo nel browser. `app/lab/layout.tsx` rende la sezione non indicizzabile e inserisce uno script che, con `?switch_account=1`, cancella la sessione salvata e ricarica `/lab/`. **[V]**
- **Schermo.** `LabApp` copre l'intera finestra (`fixed inset-0 z-[60]`): menu e footer del sito pubblico esistono ancora sotto, ma non si vedono. **[V]**
- **Stato.** `components/lab/LabContext.tsx` tiene i dati caricati e le azioni; le pagine (`DashboardPage`, `InstrumentsPage`, `ReagentsPage`, `CryoPage`, `WishlistPage`, `ManualsPage`, `TeamPage`, `AbsencesPage`, `LogPage`, `SiteStatsPage`, `AdminPage`) sono schede elencate in `LabApp.tsx`, alcune visibili solo con un permesso. Le schede del menu sono dodici e le pagine undici: la scheda "Database" non ha un componente suo, è `LogPage` aperta con `showDatabase`, ed è visibile solo con il permesso `canViewDatabase`. **[V]**
- **Regole.** Tipi, ruoli e permessi sono in `data/lab-data.ts`. Le stesse regole sono applicate anche dal database (funzioni, trigger e politiche definite negli script SQL): il controllo nel browser serve all'interfaccia, quello nel database è la protezione vera. Una regola va cambiata **in entrambi i posti**. **[V]** per il codice e gli script · **[C]** che il database in produzione corrisponda agli script
- **Dati.** `lib/supabase-data.ts`, `lib/supabase-users.ts`; i PDF dei manuali stanno in un contenitore privato chiamato `manuals` e si aprono con un indirizzo firmato a tempo (`lib/supabase-storage.ts`). **[V]**
- **Collegamento a Supabase.** Indirizzo del progetto e chiave pubblica (anon) sono valori predefiniti in `lib/supabase.ts`, sostituibili con `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Gli stessi due valori sono ripetuti in `components/SiteAnalytics.tsx`. Sono dati pubblici per natura: la protezione sta nelle politiche del database. **[V]**
- **Database.** Non esiste un sistema di migrazioni: ogni modifica è uno script `scripts/supabase-YYYY-MM-argomento.sql` che l'amministratore incolla nel SQL Editor di Supabase. L'ordine completo è nell'intestazione di `scripts/supabase-schema-reference.sql`. **[V]** per i file · **[C]** quali script siano stati eseguiti in produzione (il repository non lo registra)

## 9. Dipendenze

Da `package.json` e `package-lock.json`. **[V]**

| Pacchetto | Versione | Uso |
|---|---|---|
| `next` | 14.2.35 (fissa) | Framework |
| `react`, `react-dom` | ^18.2 (installata 18.3.1) | |
| `@supabase/supabase-js` | ^2.97.0 | Lab Manager |
| `framer-motion` | ^11.0.3 | Animazioni |
| `lucide-react` | ^0.323.0 | Icone |
| `leaflet` (+ `@types/leaflet`) | ^1.9.4 | Mappa della pagina Network |
| `jszip` | ^3.10.1 | Esportazione e importazione dei PDF (Lab Manager) |
| `qrcode` | ^1.5.4 | Etichette QR dei reagenti |
| `react-leaflet` | ^5.0.0 | **Non importato da nessun file** |
| `tailwindcss`, `postcss`, `autoprefixer` | ^3.4 / ^8.4 / ^10.4 | CSS |
| `typescript`, `eslint`, `eslint-config-next` | ^5.3 / ^8.56 / 14.2.35 | Controlli |
| `gh-pages` | ^6.3.0 | Solo per `npm run deploy`, fuori dalla procedura normale |

- `.npmrc` imposta `legacy-peer-deps=true`. **[V]** Serve perché `react-leaflet` 5 dichiara di richiedere React 19, mentre il sito usa React 18. **[P]** `npm view react-leaflet@5.0.0 peerDependencies`
- Versione di Node: non è fissata (`package.json` non ha `engines`, non c'è `.nvmrc`). Le CI usano Node 20; sul Mac di lavoro c'è Node 25.4 e build, server di sviluppo e controllo dei tipi funzionano. **[V]** · **[P]**

**Servizi esterni da cui il sito dipende**

| Servizio | Per cosa | |
|---|---|---|
| Supabase | Lab Manager, statistiche delle visite | **[V]** |
| Google Fonts | I caratteri vengono scaricati durante il build e poi serviti dal sito: il build richiede la rete | **[V]** |
| OpenStreetMap | Immagini della mappa nella pagina Network | **[V]** |
| Google Maps | Mappa della pagina Contact, caricata solo dopo un clic | **[V]** |
| Microsoft Forms | Modulo collegato dalla pagina Contact | **[V]** |
| Brevo, Google Calendar, GitHub Actions per il backup settimanale | Automazioni del Lab Manager, descritte nel manuale (sezioni 22–23). La loro configurazione vive fuori dal repository | **[C]** |

## 10. Punti delicati

1. **In locale il Lab Manager lavora sul database vero.** Senza `.env.local`, `npm run dev` collega `/lab` al progetto Supabase di produzione. **[V]**
2. **Tutto ciò che è in `public/` viene pubblicato,** anche se ignorato da git. Le foto originali stanno in `assets-originals/`. **[V]**
3. **`basePath`.** Il build per la produzione ha prefisso vuoto (`npm run build:polimi`), quello per GitHub Pages `/mimic` (`npm run build`). I link fatti con `next/link` ricevono il prefisso da soli; immagini e indirizzi scritti a mano devono usare `siteBasePath`. Dimenticarlo non si nota in locale né in produzione, ma rompe il mirror GitHub. **[V]**
4. **Caricare in produzione il build sbagliato.** `SKIP_BUILD=1 npm run sync:polimi` carica la cartella `out/` così com'è: se l'ultimo build è stato `npm run build` (prefisso `/mimic`), il sito in produzione perde stili e immagini. **[V]** logica dello script
5. **I JSON non sono validati.** TypeScript ricava i tipi dal contenuto dei file: un campo mancante o un errore di sintassi emerge solo al build, o come elemento vuoto in pagina. Publications e News vogliono le voci nuove in cima e un `id` intero non ripetuto (oggi nessun doppione). **[V]** · **[P]**
6. **Topic di ricerca.** Lo `slug` diventa l'indirizzo della pagina; l'immagine o il video di una sezione compaiono solo se il file esiste in `public/` al momento del build, altrimenti la sezione esce senza figura e senza errori. Per l'immagine della card di un topic (`ResearchCard`, pagine Research e Home) questo controllo non c'è: se il file manca, la card mostra un riquadro grigio, sempre senza errori (oggi succede al topic Liver). Le pubblicazioni correlate si trovano cercando le parole di `pubKeywords` dentro i titoli, anche come parte di parola. **[V]**
7. **Regole del Lab Manager in due posti** (browser e database), vedi sezione 8. **[V]**
8. **Dimensione di `out/`:** deve restare sotto 100 MB (limite di GitLab Pages secondo il manuale). Oggi 43 MB. **[P]** dimensione · **[C]** limite
9. **Host canonico scritto in quattro file:** `app/layout.tsx`, `app/sitemap.ts`, `app/robots.ts`, `lib/site-contacts.ts`. **[V]**
10. **`public/.htaccess` non ha effetto:** viene pubblicato ma il server lo ignora; reindirizzamenti e intestazioni di sicurezza sono configurati dal servizio ICT. **[C]** verificato con richieste al server il 26/09 e il 12/12/2026, non ricavabile dal codice
11. **Nessun test automatico.** I controlli sono tipi, lint, build e prova a mano. Il lint termina senza errori ma con avvisi noti (`<img>` al posto di `next/image`, dipendenze di hook in `LabContext.tsx`). **[P]**
12. **Il controllo dei tipi non copre tutto:** `tsconfig.json` esclude `updates/` e `supabase/` (la Edge Function è Deno). **[V]**
13. **File residui** non usati dal sito: `data/collaborations.json`, `components/ContactForm.tsx`, `react-leaflet`, `.gh-pages-config.json`, `old-grants.csv`, `updates/`, `PROJECT_SUMMARY.md`, `SETUP_INSTRUCTIONS.md`. **[V]** per i primi tre · **[C]** per gli altri (elencati nel manuale, sezione 31)
