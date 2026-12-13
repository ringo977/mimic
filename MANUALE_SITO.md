# Manuale completo — Sito web MiMic Lab e Lab Manager

> Documento di riferimento unico per chi gestisce il sito `www.mimic.polimi.it` e l'applicazione interna **Lab Manager** (`/lab`). Copre: come è fatto, come si aggiorna, come si pubblica, come si amministra il Lab Manager e il suo database, dove stanno gli accessi, cosa controllare periodicamente, cosa fare quando qualcosa si rompe.
>
> **Ultima revisione completa: 12 dicembre 2026**, verificata sul codice a quella data (commit `8364fe9`) e aggiornata lo stesso giorno dopo le correzioni che ne sono seguite: link ai PDF in Home, export ZIP dei PDF, codice di registrazione per chi rientra, allineamento degli altri documenti.
>
> **Come leggerlo.** Chi deve solo aggiungere una news o una pubblicazione legge le sezioni 8, 9, 11 e 15. Chi prende in mano tutto parte dalle sezioni 1–3 e poi segue l'indice. I nomi di pulsanti e pagine sono in inglese, come compaiono a schermo. "Da verificare" segnala ciò che non si può controllare dal repository (impostazioni di servizi esterni, stato del server).
>
> **Attenzione: il repository GitHub è pubblico.** Questo manuale non contiene password, chiavi o token: dice solo dove si trovano. Non aggiungerne mai.
>
> Se un altro documento del repository contraddice questo manuale, vale questo (vedi [sezione 33](#33-altri-documenti-del-repository)).

---

## Indice

**Orientarsi**
1. [In breve](#1-in-breve)
2. [Passaggio di consegne](#2-passaggio-di-consegne)
3. [Preparare un computer da zero](#3-preparare-un-computer-da-zero)
4. [Architettura e stack](#4-architettura-e-stack)
5. [Struttura delle cartelle](#5-struttura-delle-cartelle)

**Sito pubblico**

6. [Come funziona il sito pubblico](#6-come-funziona-il-sito-pubblico)
7. [Le pagine pubbliche](#7-le-pagine-pubbliche)
8. [I file di dati](#8-i-file-di-dati)
9. [Ricette per aggiornare i contenuti](#9-ricette-per-aggiornare-i-contenuti)
10. [Contenuti scritti nel codice](#10-contenuti-scritti-nel-codice)
11. [Immagini e video](#11-immagini-e-video)
12. [basePath e build](#12-basepath-e-build)
13. [SEO, cookie, statistiche e privacy](#13-seo-cookie-statistiche-e-privacy)

**Pubblicazione**

14. [I tre canali di pubblicazione](#14-i-tre-canali-di-pubblicazione)
15. [Procedura di pubblicazione](#15-procedura-di-pubblicazione)

**Lab Manager**

16. [Lab Manager: panoramica](#16-lab-manager-panoramica)
17. [Accesso e account](#17-accesso-e-account)
18. [Ruoli, affiliazioni e permessi](#18-ruoli-affiliazioni-e-permessi)
19. [Le pagine del Lab Manager](#19-le-pagine-del-lab-manager)
20. [Admin Panel](#20-admin-panel)
21. [Compiti ricorrenti dell'amministratore](#21-compiti-ricorrenti-dellamministratore)
22. [Automazioni](#22-automazioni)
23. [Backup, storico e ripristino](#23-backup-storico-e-ripristino)

**Supabase**

24. [Supabase: progetto e impostazioni](#24-supabase-progetto-e-impostazioni)
25. [Database: tabelle, funzioni, trigger](#25-database-tabelle-funzioni-trigger)
26. [Script SQL](#26-script-sql)
27. [Disaster recovery](#27-disaster-recovery)

**Gestione**

28. [Credenziali e file segreti](#28-credenziali-e-file-segreti)
29. [Calendario delle manutenzioni](#29-calendario-delle-manutenzioni)
30. [Troubleshooting](#30-troubleshooting)
31. [Limiti noti e punti aperti](#31-limiti-noti-e-punti-aperti)
32. [Possibili miglioramenti](#32-possibili-miglioramenti)
33. [Altri documenti del repository](#33-altri-documenti-del-repository)
34. [Glossario](#34-glossario)

---

## 1. In breve

Il sito del **MiMic Lab** (Politecnico di Milano, DEIB) è un **sito statico** che presenta team, ricerca, pubblicazioni, news, grant e collaborazioni. Nello stesso progetto vive un'applicazione interna riservata, il **Lab Manager** (`/lab`), per prenotazioni di strumenti, magazzino, azoto, acquisti, manuali, assenze.

| | Sito pubblico | Lab Manager (`/lab`) |
|---|---|---|
| Tipo | Pagine statiche (HTML generato al build) | Applicazione React che gira nel browser |
| Dati | File JSON in `data/` | Database Supabase (cloud, piano Free) |
| Come si aggiorna | Si modifica un JSON, si ricompila, si pubblica | Si usa dal browser; i dati cambiano subito |
| Accesso | Pubblico | Login, 2FA per chi amministra, solo persone registrate |
| Lingua | Inglese | Inglese |

**Indirizzi**

| Cosa | URL |
|---|---|
| Produzione (indirizzo canonico) | `https://www.mimic.polimi.it` |
| Lab Manager | `https://www.mimic.polimi.it/lab/` |
| Mirror GitHub Pages (non indicizzato) | `https://ringo977.github.io/mimic/` |
| Mirror GitLab Pages (non indicizzato) | `mimic-XXXXXX.pages.gitlab.polimi.it` (l'indirizzo esatto è in GitLab → Deploy → Pages) |
| Sorgente | `https://github.com/ringo977/mimic` (pubblico), copia in `gitlab.polimi.it/DEIB/mimic` |

**Dieci cose da sapere subito**

1. Il sito pubblico **non ha un pannello di gestione**. Ogni contenuto è in un file JSON in `data/` (o, per alcune pagine, scritto nel codice: [sezione 10](#10-contenuti-scritti-nel-codice)). Modifica → build → upload.
2. La produzione è il server del Politecnico, via **FTPS**, raggiungibile solo dalla rete Polimi o con la VPN GlobalProtect. Si pubblica con `npm run deploy:polimi`.
3. Per la produzione il build giusto è **`npm run build:polimi`**. `npm run build` è quello di GitHub Pages (prefisso `/mimic`): caricato sul server Polimi dà un sito senza stili.
4. Il codice del Lab Manager fa parte del sito (si pubblica con lo stesso deploy). I suoi **dati** invece stanno in Supabase e non passano da nessun deploy.
5. Le regole di sicurezza del Lab Manager stanno **nel database** (RLS, trigger, funzioni), non nel browser. Ogni modifica allo schema è uno script SQL in `scripts/`, eseguito a mano nel SQL Editor di Supabase. **Non rieseguire script vecchi**: riportano indietro le regole ([sezione 26](#26-script-sql)).
6. Nel database girano cinque lavori automatici: snapshot notturno, recap e-mail, sincronizzazione con Google Calendar, pulizia delle statistiche, pulizia del log della sincronizzazione ([sezione 22](#22-automazioni)).
7. Il progetto Supabase è sul **piano Free**: va in pausa dopo circa 7 giorni di inattività e Supabase non ne fa backup. Un workflow GitHub lo tiene sveglio; i backup li facciamo noi, a tre livelli ([sezione 23](#23-backup-storico-e-ripristino)).
8. I segreti non sono mai in git. Stanno in file ignorati sul computer di chi pubblica, nei secret di GitHub, in Supabase ([sezione 28](#28-credenziali-e-file-segreti)).
9. La cartella `assets-originals/` (foto originali, file di import, generatori dei PDF, diario di lavoro) esiste **solo sul Mac di Marco**: va copiata a mano a chi subentra.
10. Le pipeline di GitLab girano solo quando il Mac di Marco è acceso (l'unico runner è lì). Il mirror GitLab Pages può quindi restare indietro; la produzione non ne dipende.

---

## 2. Passaggio di consegne

Per gestire tutto servono gli accessi qui sotto. La colonna "Oggi" dice a chi è intestato ciascuno al 12/12/2026.

| Servizio | A cosa serve | Oggi | Cosa farsi dare |
|---|---|---|---|
| GitHub `ringo977/mimic` (pubblico) | Sorgente, GitHub Pages, due workflow, secret `SUPABASE_URL` e `SUPABASE_ANON_KEY` | Account personale di Marco Rasponi | Invito come collaboratore con permesso di scrittura (meglio Admin, per vedere secret e Actions), oppure trasferimento del repository |
| GitHub `ringo977/mimic-backups` (privato) | Backup settimanale cifrato del database | Marco | Accesso al repository **e** la chiave privata `age` (senza, i backup non si aprono) |
| GitLab `gitlab.polimi.it/DEIB/mimic` | Copia del sorgente e GitLab Pages | Credenziali Polimi di Marco; token personale; runner sul suo Mac | Ruolo Maintainer nel progetto, un proprio Personal Access Token (`read_repository`, `write_repository`); per le Pages, un proprio runner |
| Hosting Polimi (FTPS, utente `mimic`) | Produzione | Password nel file locale `deploy.polimi.env` | La password; VPN GlobalProtect con le proprie credenziali Polimi. Referente: ICT, `hosting@polimi.it` |
| Supabase, organizzazione "MiMicLab", progetto `mimic-lab` | Database, autenticazione, storage, Edge Function | Marco (owner) | Invito nell'organizzazione come Owner o Administrator |
| Lab Manager | Amministrazione dell'app | Flag Admin: PI e chi è stato abilitato | Un utente con flag Admin e 2FA attiva |
| Account Google del lab `mimiclab.polimi@gmail.com` | Mittente dei recap e-mail; ha scrittura sul calendario delle assenze | Credenziali di Marco, fuori dal repository | Le credenziali |
| Brevo | Invio dei recap e-mail (piano gratuito, 300 al giorno) | Account di Marco; chiave API nel Vault di Supabase (`brevo_api_key`) | Le credenziali dell'account |
| Google Cloud, progetto `mimic-lab` (ID `mimic-lab-488315`) | Service account `mimic-absences@mimic-lab-488315.iam.gserviceaccount.com` usato dalla sincronizzazione del calendario | Account Google con cui Marco l'ha creato | Ruolo Owner nel progetto (IAM) |
| Google Calendar "MiMic – Absences & Smart Working" | Calendario su cui compaiono le assenze approvate | Account Google personale di Marco; scrittura al Gmail del lab e al service account; sola lettura ai membri | "Apportare modifiche e gestire la condivisione", o trasferimento della proprietà |
| Google Search Console | Dati di ricerca Google del sito | Da verificare (account con cui è stata verificata la proprietà) | Aggiunta come utente della proprietà |
| Microsoft Forms (candidature tesi, linkato da Contact) | Raccolta candidature degli studenti magistrali | Da verificare (account Polimi di chi l'ha creato) | Condivisione del modulo |
| Pagina LinkedIn `linkedin.com/company/mimiclab` | Linkata dal footer | Amministratori della pagina | Ruolo di amministratore, se serve |
| Caselle `mimic@polimi.it`, `mimic-applications-deib@polimi.it` | Contatti pubblicati sul sito | Da verificare chi le riceve | — |
| Chiave privata `age` | Aprire i backup settimanali | Password manager di Marco | Una copia, custodita in un password manager |

**Materiale che non è in nessun repository** (solo sul Mac di Marco, da copiare):

| Cartella o file | Contenuto |
|---|---|
| `assets-originals/` | Foto originali ad alta risoluzione; `import-2026-09/` con i CSV e gli Excel dell'import iniziale, i generatori Python in `tools/` (guida utente, documento permessi, stock, cryo, censimento), i PDF `MiMic-Lab-Manager-user-guide.pdf` e `MiMic-Lab-Manager-permissions.pdf` (+ `.docx`), e `README.md`: il **diario di lavoro** da settembre 2026, con il perché di ogni scelta |
| `reference/` | Materiale di sola consultazione |
| `ASSESSMENT_*.md` | Valutazioni di sicurezza interne. **Mai su GitHub** |
| `deploy.polimi.env`, `deploy.gitlab.env`, `deploy.polimi.cert.pem` | Credenziali di pubblicazione e certificato del server ([sezione 28](#28-credenziali-e-file-segreti)) |

---

## 3. Preparare un computer da zero

Istruzioni per macOS (la macchina usata finora). Su Linux cambiano solo i comandi di installazione.

**Programmi**

| Programma | A cosa serve | Installazione |
|---|---|---|
| Node.js 20 o successivo, con npm | Build e anteprima. La CI usa Node 20; in locale è stato usato fino a Node 25 | `brew install node` |
| git | Versionamento | Già presente con gli strumenti Xcode |
| lftp | Upload FTPS | `brew install lftp` |
| python3 | Lo usa lo script di deploy per codificare la password | Già presente su macOS |
| GlobalProtect | VPN del Politecnico, necessaria per l'FTPS da fuori sede | Dal portale ICT Polimi |
| `sips` | Ridimensionare le immagini | Già presente su macOS |
| Docker Desktop (facoltativo) | Provare gli script SQL su un Postgres usa-e-getta prima di eseguirli in produzione | `brew install --cask docker` |

**Passi**

```bash
# 1. Sorgente
git clone https://github.com/ringo977/mimic.git
cd mimic

# 2. Dipendenze (il file .npmrc imposta già legacy-peer-deps)
npm ci

# 3. Anteprima locale
npm run dev            # http://localhost:3000  — il Lab Manager è su /lab

# 4. File di credenziali (partendo dai modelli, poi inserire i valori veri)
cp deploy.polimi.env.example deploy.polimi.env
cp deploy.gitlab.env.example deploy.gitlab.env

# 5. (consigliato, con la VPN attiva) fissare il certificato del server FTPS
openssl s_client -connect 131.175.186.58:2121 -starttls ftp </dev/null \
  2>/dev/null | openssl x509 > deploy.polimi.cert.pem

# 6. Prova: build di produzione e dimensione
npm run build:polimi && du -sh out/
```

Note:
- In `deploy.polimi.env` la password va tra **apici singoli** (`FTP_PASS='...'`) se contiene `!` o spazi.
- `.env.local` non serve: l'indirizzo del progetto Supabase e la chiave pubblica (anon) hanno un valore predefinito in `lib/supabase.ts`. Serve solo per puntare a un altro progetto (`cp .env.local.example .env.local`).
- Tutti questi file sono in `.gitignore`. Prima di ogni commit, `git status` non deve mostrarli.
- La cartella `assets-originals/` va copiata nella radice del progetto: è ignorata da git e non finisce nel sito.

---

## 4. Architettura e stack

- **Framework:** Next.js 14 (App Router) con **export statico** (`output: 'export'` in `next.config.js`). Il build scrive HTML, CSS e JavaScript nella cartella `out/`. In produzione non gira nessun server Node: Apache serve file.
- **Linguaggio:** TypeScript.
- **Stile:** Tailwind CSS con i colori dell'identità Polimi (variabili in `app/globals.css`, classi `polimi-*` in `tailwind.config.ts`).
- **Font:** Manrope (testo) e Frank Ruhl Libre (titoli), caricati con `next/font/google`.
- **Animazioni:** Framer Motion. **Icone:** Lucide React.
- **Mappe:** Leaflet con tasselli OpenStreetMap (pagina Network); Google Maps incorporato su richiesta (pagina Contact).
- **Backend del Lab Manager:** Supabase: autenticazione, database PostgreSQL, storage dei PDF, una Edge Function, lavori pianificati con `pg_cron`.
- **Servizi esterni collegati:** Brevo (recap e-mail), Google Calendar (assenze), GitHub Actions (mirror, keep-alive, backup), Microsoft Forms (candidature).

**Dipendenze** (da `package.json`)

| Pacchetto | Ruolo |
|---|---|
| `next` 14.2.35, `react`, `react-dom` 18 | Framework e interfaccia |
| `@supabase/supabase-js` | Client Supabase (Lab Manager e statistiche visite) |
| `framer-motion`, `lucide-react` | Animazioni, icone |
| `leaflet`, `@types/leaflet` | Mappa Network |
| `react-leaflet` | Installato ma **non usato** dal codice; con ogni probabilità è il motivo di `legacy-peer-deps` in `.npmrc` |
| `jszip` | ZIP dei PDF nel backup del Lab Manager |
| `qrcode` | Etichette QR dei reagenti |
| `tailwindcss`, `postcss`, `autoprefixer` | Stile |
| `typescript`, `eslint`, `eslint-config-next` | Sviluppo |
| `gh-pages` | Deploy manuale su GitHub Pages (riserva) |

Non ci sono test automatici. I controlli sono: `npx tsc --noEmit` (tipi), `npm run lint`, il build, l'anteprima locale.

---

## 5. Struttura delle cartelle

```
mimic/
├── app/                          # Pagine (Next.js App Router)
│   ├── layout.tsx                # Layout radice: font, metadati, Open Graph, JSON-LD, navbar, footer,
│   │                             #   banner cookie, statistiche
│   ├── page.tsx                  # Homepage
│   ├── globals.css               # Stili globali, colori Polimi, stampa etichette QR
│   ├── icon.svg                  # Favicon
│   ├── sitemap.ts, robots.ts     # sitemap.xml e robots.txt generati al build
│   ├── team/page.tsx
│   ├── research/page.tsx
│   ├── research/[slug]/page.tsx  # Una pagina per ogni topic di ricerca
│   ├── publications/page.tsx + PublicationsPageClient.tsx
│   ├── grants/page.tsx + GrantsPageClient.tsx
│   ├── news/page.tsx + NewsPageClient.tsx
│   ├── network/page.tsx
│   ├── technology-facilities/page.tsx
│   ├── contact/page.tsx
│   ├── join/page.tsx             # Solo un reindirizzamento a /contact
│   ├── privacy/page.tsx, cookie-policy/page.tsx
│   └── lab/                      # Lab Manager
│       ├── layout.tsx            # noindex + pulizia sessione con ?switch_account=1
│       ├── page.tsx              # Carica LabApp solo nel browser
│       └── reset-password/page.tsx
│
├── data/                         # CONTENUTO del sito pubblico
│   ├── publications.json, news.json, team.json, grants.json, network.json, research.json
│   ├── collaborations.json       # Residuo: non usato da nessuna pagina
│   └── lab-data.ts               # Lab Manager: tipi, ruoli, matrice permessi, regole di prenotazione e assenze
│
├── components/
│   ├── Navbar, Footer, FooterLinks, Hero, GridBackground, ScrollToTop
│   ├── TeamCard, PICard, PublicationCard, CiteButton, NewsCard, ResearchCard, FacilityGallery
│   ├── NetworkMap                # Mappa Leaflet
│   ├── ClickToLoadMap            # Google Maps caricato solo dopo un clic (Contact)
│   ├── CookieConsent, SiteAnalytics
│   ├── ContactForm               # Residuo: non usato da nessuna pagina
│   ├── ui/Button, ui/Card, ui/useDialogA11y
│   └── lab/                      # Lab Manager
│       ├── LabApp                # Login, creazione account, 2FA, menu, cambio password, recap
│       ├── LabContext            # Stato dell'app, caricamento e salvataggio su Supabase, banner d'errore
│       ├── AuthShell, LabPasswordResetPage
│       ├── DashboardPage         # Home, calendari giorno/settimana, finestra di prenotazione
│       ├── InstrumentsPage, MultiDayFields
│       ├── ReagentsPage, ReagentFormModal, ReagentQrModal, ReagentConsumption, AntibodyPanelModal
│       ├── CryoPage, WithdrawVialModal
│       ├── WishlistPage, ManualsPage, TeamPage, UserDetailModal
│       ├── AbsencesPage, AbsenceStatusBadge
│       ├── LogPage, SiteStatsPage
│       ├── AdminPage             # Admin Panel (13 schede)
│       └── HistoryPanel, ConfirmDialog
│
├── lib/
│   ├── site-base-path.ts         # Prefisso URL del sito (basePath)
│   ├── site-contacts.ts          # E-mail, LinkedIn, URL del sito
│   ├── citations.ts              # Formati APA, IEEE, BibTeX, RIS
│   ├── supabase.ts               # Client Supabase
│   ├── supabase-users.ts, supabase-data.ts, supabase-storage.ts
│   ├── lab-auth.ts               # Regola della password
│   ├── backup.ts, history.ts     # Backup JSON/ZIP, storico e ripristini
│   ├── csv.ts                    # Export CSV
│   ├── antibodies.ts             # Lettura dei nomi degli anticorpi, pannelli IF
│   ├── reagent-consumption.ts    # Consumi dai movimenti di magazzino
│   └── lab-deeplink.ts           # Link dei QR (#reagent=<id>)
│
├── public/
│   ├── images/{home,logos,news,partners,research,team,technology}/ + og-default.png
│   ├── videos/
│   └── .htaccess                 # Oggi ignorato dal server Polimi (vedi sezione 14)
│
├── scripts/
│   ├── deploy-polimi-ftp.sh      # Deploy FTPS (produzione)
│   ├── sync-gitlab.sh            # Copia su GitLab
│   ├── gitlab-ci.root.yml        # CI del monorepo GitLab (copiata là a ogni sync)
│   ├── ci-db-backup.sh           # Usato dal repository dei backup
│   ├── create-lab-accounts.mjs   # Creazione di account in blocco
│   └── supabase-*.sql            # 56 script del database (sezione 26)
│
├── supabase/
│   ├── config.toml
│   └── functions/gcal-sync/index.ts   # Edge Function: assenze su Google Calendar
│
├── docs/policy-assenze.html      # Policy assenze stampabile (bozza luglio 2026)
├── .github/workflows/            # deploy-github-pages.yml, keep-supabase-alive.yml
├── .cursor/rules/site-operations.mdc   # Promemoria per l'assistente AI dell'editor
├── next.config.js, tailwind.config.ts, tsconfig.json, postcss.config.js, .eslintrc.json, .npmrc
├── package.json, package-lock.json
├── *.example                     # Modelli dei file di credenziali
├── MANUALE_SITO.md               # Questo manuale
├── README.md, SITE_UPDATE_GUIDE.md, DEPLOY_FTPS.md, PROJECT_SUMMARY.md, SETUP_INSTRUCTIONS.md
├── updates/, old-grants.csv      # Materiale storico, non usato dal codice
│
│   # Non versionati (in .gitignore):
├── out/, .next/, node_modules/   # Generati
├── .gitlab-clone/                # Copia di lavoro del repository GitLab
├── assets-originals/, reference/ # Originali e materiale interno
└── deploy.*.env, deploy.polimi.cert.pem, *.rtf, ASSESSMENT_*.md, "mimic passwd.txt"
```

---

## 6. Come funziona il sito pubblico

Le pagine **importano i file JSON di `data/` al momento del build**. Next.js legge i JSON e scrive il contenuto nell'HTML finale: in produzione non ci sono interrogazioni né API. Finché non si ricompila e non si ricarica, online non cambia nulla.

| Pagina | Dati |
|---|---|
| `/` | `research.json`, `news.json`; i contatori leggono anche `team`, `publications`, `grants`, `network` |
| `/team` | `team.json` + `publications.json` (elenco "Publications @MiMic" nella scheda di ciascuno) |
| `/research` e `/research/<slug>` | `research.json` + `publications.json` |
| `/publications` | `publications.json` + `team.json` (filtro per autore) |
| `/grants` | `grants.json` |
| `/news` | `news.json` |
| `/network` | `network.json` |
| `/technology-facilities`, `/contact`, `/privacy`, `/cookie-policy` | Nessun file dati: testo nel codice |

### Collegamenti automatici tra i dati

Sono tutti basati su **confronti di testo**: basta scrivere un nome in modo diverso perché il collegamento si perda.

- **Filtro per autore in Publications.** Per ogni PI e membro si prende l'ultima parola del nome (cognome) e l'iniziale della prima; compaiono nel menu gli autori scritti esattamente come `"Cognome, I."`. Gli alumni non entrano nel filtro.
- **"Publications @MiMic" nelle schede del team.** Cerca `"Cognome, I."` dentro gli autori di ogni pubblicazione (esclusi i Book Chapter). Le parole di una o due lettere vengono ignorate, quindi un cognome composto ("De Rossi") si riduce all'ultima parola.
- **Pubblicazioni correlate a un topic di ricerca.** Una pubblicazione compare nel topic se il suo **titolo** contiene una delle parole in `pubKeywords` (minuscole, anche come parte di una parola: "liver" trova anche "de**liver**y"). Scegliere parole chiave abbastanza specifiche.
- **Contatori in homepage.** Calcolati dai dati e arrotondati per difetto al multiplo di 5, con un "+": 107 pubblicazioni → "105+". Team = PI + membri (senza alumni); Financed Projects = grant correnti + passati; International Partners = tutti i collaboratori di `network.json`.
- **Ultime news e topic in homepage.** Sono i **primi tre elementi** dei rispettivi array, senza ordinamento per data: conta l'ordine nel file.
- **Grant e Network.** PHOENIX, BuonMarrow e AI-RITMIA sono descritti due volte, in `grants.json` e in `network.json`: quando cambia qualcosa vanno aggiornati entrambi.

Non esiste invece alcuna evidenziazione automatica degli autori del lab nell'elenco delle pubblicazioni: gli autori sono stampati come testo semplice.

---

## 7. Le pagine pubbliche

Conteggi al 12/12/2026.

**Menu** (uguale su desktop e mobile, in `components/Navbar.tsx`): Home, Team, Research, Technology, Publications, Grants, News, Network, Contact, più il pulsante **Lab Login** verso `/lab`. Il footer (`components/Footer.tsx`, `FooterLinks.tsx`) ripete le stesse voci e aggiunge indirizzo, LinkedIn, Accessibility (pagina esterna Polimi), Privacy Policy, Cookie Policy e **Privacy Settings** (riapre il banner cookie).

### Homepage `/`
Immagine di apertura con titolo e quattro contatori; "About Our Lab" con foto di gruppo; tre riquadri "Lab Highlights" (pubblicazioni in evidenza, tecnologia e brevetti, ruoli e premi); i primi tre topic di ricerca; le tre news più recenti; invito al contatto. I contatori, i topic e le news vengono dai dati; **tutto il resto è scritto in `app/page.tsx`** e va aggiornato a mano ([sezione 10](#10-contenuti-scritti-nel-codice)).

### Team `/team` — 2 PI, 24 membri, 0 alumni
Tre gruppi da `team.json`: `pis`, `members`, `alumni` (la sezione Alumni compare solo se l'array non è vuoto). Ogni persona ha una card con foto, ruolo e bio breve; "Read more" apre la scheda con bio estesa, e-mail, Scopus, ORCID (i badge compaiono solo se il campo è compilato), LinkedIn per i PI, e l'elenco delle sue pubblicazioni. L'ordine a schermo è l'ordine nel file.

### Research `/research` e `/research/<slug>` — 12 topic, 20 parole chiave
Card dei topic; ognuno ha una pagina propria con le sue sezioni (testo più immagine o video) e le pubblicazioni correlate. Slug attuali: `cardiac-tissue`, `articular-joints`, `neuromuscular-circuits`, `gut-microbiome`, `bone-marrow`, `brain`, `respiratory-system`, `liver-functions`, `microvasculature-systems`, `tumour-models`, `multi-organ`, `technological-innovations`. Se il file dell'immagine di una sezione non esiste, la sezione esce con il solo testo, senza errori (oggi succede a 11 sezioni: [sezione 31](#31-limiti-noti-e-punti-aperti)).

### Technology & Facilities `/technology-facilities`
Sei tecnologie, un flusso in quattro passi, i numeri di brevetti e trasferimenti, quattro schede sulle strutture con galleria fotografica a rotazione, un video. **Tutto il contenuto è scritto in `app/technology-facilities/page.tsx`.** La homepage linka le ancore `#microfabrication` e `#ip` di questa pagina: non rinominarle.

### Publications `/publications` — 107 voci (99 Journal Article, 8 Book Chapter), dal 2011
Filtri per anno, tipo e autore (del lab), combinabili; non c'è ricerca testuale. Risultati raggruppati per anno. Ogni voce ha il link al DOI e il pulsante **Cite** (copia in APA o IEEE, scarica BibTeX o RIS). **Export all** scarica l'elenco filtrato in `.bib` o `.ris`. In fondo, statistiche calcolate dai dati.

### Grants `/grants` — 5 correnti, 21 passati
"Current Projects" con acronimo, titolo, periodo, programma, bando, ruolo, link al sito o a CORDIS e abstract a comparsa. "Past Projects" con gli stessi dati essenziali e l'anno di assegnazione. Gli importi (`totalGrant`, `localGrant`) sono nel file ma **non vengono mostrati**.

### News `/news` — 39 voci
Filtro per tag: News, Publication, Conference, Award, Event, Outreach. Ogni card apre una finestra con testo completo, galleria con didascalie, link "Read more". I colori dei tag sono in `components/NewsCard.tsx`, l'elenco dei filtri in `app/news/NewsPageClient.tsx`: un tag nuovo va aggiunto in entrambi.

### Network `/network` — 4 progetti, 2 società, 1 spin-off, 19 collaboratori
Progetti finanziati, società scientifiche (EUROoCS, iMPSS), spin-off (BiomimX) e mappa dei collaboratori. I collaboratori con le stesse coordinate condividono un segnaposto (oggi 14 segnaposto). Il segnaposto del laboratorio è fisso nel codice (`components/NetworkMap.tsx`).

### Contact `/contact`
Motivi per unirsi al lab, quattro tipi di posizione, come candidarsi, indirizzo, mappa. **Non c'è un modulo di contatto**: la pagina offre link `mailto:` a `mimic-applications-deib@polimi.it` e, per gli studenti magistrali Polimi, un modulo Microsoft Forms esterno. La mappa di Google si carica solo dopo il clic su "Load map". Tutto il testo è in `app/contact/page.tsx`.

### `/join`
Esiste solo come reindirizzamento a `/contact` (vecchi link). Non è nel menu né nella sitemap.

### Privacy `/privacy` e Cookie Policy `/cookie-policy`
Testi legali, scritti nel codice. Titolare: Politecnico di Milano; contatti `dirgen@polimi.it` e `privacy@polimi.it`. Entrambe riportano "Last updated: September 2026", da aggiornare a mano a ogni modifica.

---

## 8. I file di dati

### Regole valide per tutti

- **Validare il JSON dopo ogni modifica.** L'errore che rompe il build è quasi sempre una virgola di troppo o mancante.
  ```bash
  node -e "JSON.parse(require('fs').readFileSync('data/news.json','utf8')); console.log('OK')"
  ```
- I percorsi delle immagini si scrivono a partire dalla radice del sito, senza prefissi: `/images/news/foto.jpg` (il file sta in `public/images/news/foto.jpg`).
- I nuovi `id` sono interi: usare il massimo esistente più uno, mai riusare un id cancellato.

### `data/publications.json` — chiave `publications`

| Campo | Obbligatorio | Note |
|---|---|---|
| `id` | sì | Intero. Massimo attuale 108 → il prossimo è **109** |
| `authors` | sì | Array di stringhe nel formato **`"Cognome, Iniziali."`** (`"Rasponi, M."`, `"Bhagwan, J.R."`). Non `"Marco Rasponi"` |
| `title`, `journal` | sì | |
| `year` | sì | Numero |
| `type` | sì | `"Journal Article"` o `"Book Chapter"` (gli unici con colore e conteggio previsti) |
| `doi` | sì | Solo il DOI, **senza** `https://doi.org/` |
| `volume`, `pages` | no | Stringhe |
| `pdf` | no | Previsto dal codice, mai usato |

Le nuove pubblicazioni vanno **in cima** all'array.

```json
{
  "id": 109,
  "authors": ["Cognome, A.", "Rasponi, M.", "Occhetta, P."],
  "title": "Titolo dell'articolo",
  "journal": "Nome della rivista",
  "year": 2027,
  "volume": "12(3)",
  "pages": "e12345",
  "doi": "10.1000/esempio.2027.001",
  "type": "Journal Article"
}
```

### `data/news.json` — chiave `news`

| Campo | Obbligatorio | Note |
|---|---|---|
| `id` | sì | Intero. Massimo attuale 40 → il prossimo è **41** |
| `date` | sì | `"YYYY-MM-DD"` |
| `title`, `excerpt` | sì | `excerpt` è il testo completo; gli a capo (`\n`) sono rispettati nella finestra |
| `tag` | sì | Uno tra `News`, `Publication`, `Award`, `Conference`, `Event`, `Outreach`. `Publication` per un articolo appena uscito; `News` per stampa e media |
| `tags` | no | Array, quando servono due tag (es. `["Award","Conference"]`); se presente sostituisce `tag` |
| `image` | no | Copertina della card |
| `gallery`, `captions` | no | Due array della **stessa lunghezza**. Mettere la copertina come prima immagine della galleria |
| `link` | no | Link "Read more": URL esterno, oppure percorso interno che inizia con `/` |

Le nuove news vanno **in cima**: la homepage mostra le prime tre del file.

```json
{
  "id": 41,
  "date": "2027-01-15",
  "title": "Titolo della news",
  "excerpt": "Primo paragrafo.\n\nSecondo paragrafo.",
  "tag": "Conference",
  "image": "/images/news/Evento2027/evento-1.jpg",
  "gallery": ["/images/news/Evento2027/evento-1.jpg", "/images/news/Evento2027/evento-2.jpg"],
  "captions": ["Didascalia della prima foto", "Didascalia della seconda foto"],
  "link": "https://esempio.org/pagina"
}
```

### `data/team.json` — chiavi `pis`, `members`, `alumni`

| Campo | Note |
|---|---|
| `id` | Solo per `members` (massimo attuale 25 → prossimo 26). I PI non hanno id |
| `name` | Nome e cognome. Il cognome (ultima parola) serve ai collegamenti con le pubblicazioni |
| `role` | Testo libero. In uso: Full Professor, Associate Professor, Scientific Project Manager, Assistant Professor, Lab Manager, PostDoc Researcher, MSCA Postdoctoral Fellow, Experienced Researcher, PhD Student, Visiting PhD Student |
| `email` | |
| `bio` | Bio breve (card) |
| `bioFull` | Bio estesa (scheda); se manca si usa `bio` |
| `image` | `/images/team/nome-cognome.jpg` |
| `scopusId`, `orcid` | Stringa vuota se non ci sono |
| `linkedin` | Solo per i PI |

L'ordine nell'array è l'ordine a schermo: per anzianità e ruolo.

### `data/grants.json` — chiavi `current`, `past`

| Campo | `current` | `past` | Note |
|---|---|---|---|
| `id` | sì | sì | Numerazioni separate: correnti 1–5, passati 1–21 (più recente in cima) |
| `acronym`, `title` | sì | sì | `acronym` può essere vuoto nei passati |
| `program` | sì | sì | In uso: `European`, `Italian`, `UK-MRC`, `Swiss` |
| `call`, `role`, `period` | sì | sì | `role`: `Coordinator` o `Partner`; `period`: `"2025-2028"` |
| `website` | sì | sì | URL, solo dominio, oppure `null` |
| `cordisUrl` | sì | no | |
| `abstract` | sì | no | Nei passati, se presente, compare come "Show Description" |
| `yearGranted`, `totalGrant`, `localGrant` | — | sì | Gli importi non sono mostrati sul sito |

### `data/network.json` — chiavi `projects`, `societies`, `spinoff`, `collaborators`

- `projects`: `id` (testo), `name`, `fullTitle`, `program`, `period`, `role`, `logo`, `description`, `website`, `cordisUrl`; facoltativo `comingSoon`.
- `societies` e `spinoff` (oggetto singolo): `id`, `name`, `fullName`, `logo`, `description`, `website`.
- `collaborators`: `name`, `affiliation`, `location`, `lat`, `lng`, `url`; facoltativo `project` (etichetta sul segnaposto). Senza `lat` e `lng` il collaboratore è in elenco ma non sulla mappa.

### `data/research.json` — chiavi `projects`, `keywords`

- `projects`: `id`, `slug` (diventa l'URL: minuscole e trattini, non cambiarlo dopo la pubblicazione), `title`, `description`, `tags[]`, `image`, facoltativo `video`, `sections[]`, `pubKeywords[]`.
- Ogni elemento di `sections`: `title`, `text`, `image`, facoltativo `video`. Se c'è un video ha la precedenza sull'immagine; il fotogramma di anteprima è il file con lo stesso nome più `-poster.jpg` (`brain-3d.mp4` → `brain-3d-poster.jpg`).
- `keywords`: elenco di parole mostrate come etichette nella pagina Research.

### File che non servono al sito

- `data/collaborations.json`: residuo della prima versione, non letto da nessuna pagina. Le collaborazioni vere sono in `network.json`.
- `data/lab-data.ts`: non è contenuto del sito pubblico; è codice del Lab Manager.

---

## 9. Ricette per aggiornare i contenuti

Dopo ogni ricetta: validare il JSON, guardare l'anteprima (`npm run dev`), poi pubblicare ([sezione 15](#15-procedura-di-pubblicazione)).

### 9.1 Nuova pubblicazione
1. Aprire `data/publications.json` e aggiungere la voce **in cima** con il prossimo `id`.
2. Autori nel formato `"Cognome, Iniziali."`, DOI senza prefisso. Controllare su Crossref o sul sito dell'editore come sono indicizzati i cognomi composti.
3. Se la pubblicazione merita una news: [9.2](#92-nuova-news) con tag `Publication`.
4. Se deve comparire tra le tre "Featured Publications" della homepage: modificarle a mano in `app/page.tsx`.
5. Controllare nell'anteprima che compaia nei topic di ricerca giusti (dipende dalle parole del titolo e da `pubKeywords`).

### 9.2 Nuova news
1. Preparare le immagini: per gli eventi con più foto una sottocartella `public/images/news/NomeEventoAAAA/`; ridurle a 1200 px e sotto i 300 KB ([sezione 11](#11-immagini-e-video)).
2. Aggiungere la voce **in cima** a `data/news.json` con il prossimo `id`, data `YYYY-MM-DD`, tag.
3. Con più foto: `gallery` e `captions` della stessa lunghezza, copertina come prima immagine. Con una sola foto basta `image`: una galleria di un solo elemento non mostra la didascalia.
4. Per le figure di un articolo, indicare la licenza nella didascalia (es. "CC BY 4.0").

### 9.3 Persone del team
- **Arrivo.** Foto quadrata 800×800 px, sotto i 200 KB, in `public/images/team/nome-cognome.jpg`. Aggiungere la persona in `members` nella posizione giusta per anzianità, con il prossimo `id`. La registrazione nel Lab Manager è una cosa separata ([sezione 21](#21-compiti-ricorrenti-dellamministratore)).
- **Modifica.** Cambiare ruolo, bio, foto nel file. Se cambia il cognome o il modo di scriverlo, controllare che l'elenco delle sue pubblicazioni compaia ancora.
- **Uscita.** Togliere la voce da `members`; se si vuole ricordarla, spostarla in `alumni` (la sezione comparirà sul sito). Togliere la foto da `public/images/team/` se non serve più.

### 9.4 Grant
- **Nuovo progetto in corso.** Aggiungere in cima a `current` con il prossimo `id`. Se è un progetto con consorzio e logo, aggiungerlo anche in `network.json` → `projects`.
- **Progetto concluso.** Togliere la voce da `current` e aggiungerne una in cima a `past` con `id` 22 (poi 23, ...), `yearGranted`, importi se noti. Se era anche in `network.json`, decidere se lasciarlo.

### 9.5 Network
- **Nuovo collaboratore.** Aggiungere a `collaborators` con `lat` e `lng` (coordinate decimali, es. da Google Maps: clic destro sul punto). Stesse coordinate di un altro = stesso segnaposto.
- **Nuovo progetto o società.** Logo in `public/images/partners/` (circa 400 px di larghezza), poi la voce in `projects` o `societies`.

### 9.6 Topic di ricerca
- **Testi.** Modificare `description` e le `sections` in `research.json`.
- **Immagini e video.** File in `public/images/research/`: `<topic>.jpg` per la card, `<topic>-<sezione>.jpg` per le sezioni; i video `.mp4` nella stessa cartella con il loro `-poster.jpg`. Tenere i video sotto 1,5 MB.
- **Pubblicazioni correlate.** Si regolano con `pubKeywords` (minuscole). Dopo ogni modifica guardare l'elenco nell'anteprima.
- **Nuovo topic.** Nuova voce in `projects` con uno `slug` nuovo: la pagina e la voce in sitemap si creano da sole. I primi tre del file sono quelli in homepage.

### 9.7 Technology & Facilities
Modificare `app/technology-facilities/page.tsx`: array `technologies` in alto, numeri di brevetti nella sezione "IP & Technology Transfer", elenchi delle foto nelle quattro schede. Le foto stanno in `public/images/technology/facilities/` e sono richiamate una per una con nome ed estensione esatti (ci sono sia `.jpg` sia `.jpeg`).

### 9.8 Homepage
In `app/page.tsx`: testo "About Our Lab", foto di gruppo e didascalia, i tre riquadri "Lab Highlights". I numeri "7 patents filed, 3 transferred" compaiono sia qui sia nella pagina Technology: cambiarli in entrambe.

### 9.9 Posizioni aperte e contatti
- Posizioni, requisiti e istruzioni per candidarsi: `app/contact/page.tsx`.
- Indirizzi e-mail, LinkedIn, URL del sito: `lib/site-contacts.ts`.
- Indirizzo postale: è ripetuto in quattro file ([sezione 10](#10-contenuti-scritti-nel-codice)).

### 9.10 Privacy e cookie
Se cambiano le statistiche, le mappe, il fornitore dei moduli o l'hosting, aggiornare `app/privacy/page.tsx` e `app/cookie-policy/page.tsx` e la riga "Last updated" di entrambe. La durata di conservazione delle statistiche (13 mesi) è scritta nelle due pagine e nello script `scripts/supabase-page-views-retention.sql`: devono restare uguali.

---

## 10. Contenuti scritti nel codice

Queste parti non si aggiornano da sole né da un file dati.

| Cosa | Dove | Quando toccarlo |
|---|---|---|
| Anno del copyright nel footer | `components/Footer.tsx` | Si calcola **al momento del build**: ogni gennaio serve un build e un deploy, anche senza altre modifiche |
| "Last updated: September 2026" | `app/privacy/page.tsx`, `app/cookie-policy/page.tsx` | A ogni modifica dei testi |
| Featured Publications (tre articoli) | `app/page.tsx` | Quando esce un articolo di rilievo |
| "7 patents filed, 3 transferred", spin-off BiomimX (2017) | `app/page.tsx` e `app/technology-facilities/page.tsx` | Quando cambiano i numeri, in entrambi |
| Ruoli e premi ("Chair, EUROoCS", "Vice President ... IAMPS") | `app/page.tsx` | A fine mandato |
| Foto di gruppo e didascalia ("EUROoCS Annual Meeting 2024") | `app/page.tsx`, `public/images/home/team-photo.png` | Quando c'è una foto nuova |
| Titolo e sottotitolo di apertura | `components/Hero.tsx` | Raramente |
| Tecnologie, strutture, foto, video | `app/technology-facilities/page.tsx` | Quando cambia la dotazione |
| Posizioni aperte, come candidarsi, link al modulo Microsoft Forms | `app/contact/page.tsx` | Quando cambiano bandi o procedure |
| Indirizzo del laboratorio | `app/contact/page.tsx`, `components/Footer.tsx`, `app/layout.tsx` (JSON-LD), `components/ClickToLoadMap.tsx` | In caso di trasloco, in tutti e quattro; più l'URL della mappa in `app/contact/page.tsx` e le coordinate in `components/NetworkMap.tsx` |
| E-mail, LinkedIn, URL del sito | `lib/site-contacts.ts`; l'URL del sito è ripetuto in `app/sitemap.ts`, `app/robots.ts`, `app/layout.tsx` | Se cambiano |
| Partita IVA, codice fiscale, sede legale | `components/Footer.tsx` | Mai, salvo cambi dell'Ateneo |
| Link Accessibility | `components/FooterLinks.tsx` | Se Polimi sposta la pagina |
| Descrizione e parole chiave del sito, codice di verifica Google | `app/layout.tsx` | Raramente |
| Tag delle news e loro colori | `app/news/NewsPageClient.tsx`, `components/NewsCard.tsx` | Quando si introduce un tag |
| Colori dei tipi di pubblicazione | `components/PublicationCard.tsx` | Quando si introduce un tipo |
| Titolare del trattamento, contatti privacy | `app/privacy/page.tsx`, `app/cookie-policy/page.tsx` | Se cambiano |

---

## 11. Immagini e video

| Tipo | Cartella | Dimensione | Formato |
|---|---|---|---|
| Foto del team | `public/images/team/` | 800×800 px, sotto 200 KB | `.jpg` |
| News | `public/images/news/` (sottocartella per evento) | lato lungo 1200 px, sotto 300 KB | `.jpg` |
| Research | `public/images/research/` | 1200 px, sotto 300 KB; video sotto 1,5 MB | `.jpg`, `.mp4` |
| Loghi partner | `public/images/partners/` | circa 400 px | `.png`, `.jpg` |
| Strutture | `public/images/technology/facilities/` | 1200 px | `.jpg`, `.jpeg` |
| Homepage, loghi del sito | `public/images/home/`, `public/images/logos/` | — | |
| Anteprima per i social | `public/images/og-default.png` | 1200×630 px | `.png` |

**Nomi:** minuscole e trattini (`marco-rasponi.jpg`). Per le news del 2026 in poi: una sottocartella per evento (`EUROoCS2026/`, `Heart-on-Chip-AdvBio-2026/`) con nomi descrittivi.

**Ridimensionare su macOS:**
```bash
sips -Z 1200 public/images/news/Evento2027/foto.jpg     # lato lungo massimo 1200 px
sips -Z 800  public/images/team/nome-cognome.jpg
sips -s format jpeg -s formatOptions 80 foto.png --out foto.jpg   # PNG → JPG compresso
```

**Limite dei 100 MB.** GitLab Pages rifiuta un sito più grande di 100 MB. Oggi `out/` pesa circa **40 MB** (305 file), di cui 31 MB sono `public/`. Controllo:
```bash
npm run build:polimi && du -sh out/
find public -size +500k -exec ls -lh {} +     # i file più pesanti
```

**Regola degli originali.** Foto ad alta risoluzione, PDF interni, programmi di congressi vanno in `assets-originals/`, **mai in `public/`**: tutto ciò che sta in `public/` viene copiato in `out/` e caricato sul server pubblico, anche se git lo ignora.

---

## 12. basePath e build

Lo stesso codice è pubblicato a tre indirizzi. Cambia il **basePath**, cioè il prefisso che precede ogni percorso.

| Destinazione | basePath | Comando di build | Indicizzabile |
|---|---|---|---|
| Polimi (produzione) | vuoto | `npm run build:polimi` | sì |
| GitLab Pages | vuoto | fatto dalla CI: `BASE_PATH= FORCE_NOINDEX=1 npm run build` | no |
| GitHub Pages | `/mimic` | `npm run build` (fatto dal workflow a ogni push) | no |
| Sviluppo locale | vuoto | `npm run dev` | — |

Logica in `next.config.js`:
- se la variabile d'ambiente `BASE_PATH` è definita (anche vuota) si usa quella; altrimenti `/mimic` in produzione e vuoto in sviluppo;
- il valore finisce in `NEXT_PUBLIC_BASE_PATH`, letto da `lib/site-base-path.ts` come `siteBasePath`;
- i componenti antepongono `siteBasePath` a ogni immagine, sfondo e video scritto a mano. I link fatti con `next/link` lo ricevono da soli. Un link interno scritto come `<a href="/pagina">` invece **non** lo riceve: funziona in produzione ma si rompe sul mirror GitHub;
- i mirror ricevono `noindex, nofollow` (quando il basePath non è vuoto o `FORCE_NOINDEX=1`), così Google indicizza solo `www.mimic.polimi.it`.

**`trailingSlash: true`** fa sì che l'export crei `lab/index.html` invece di `lab.html`: senza, Apache risponde 403 su `/lab/`. Non toglierlo.

**`images: { unoptimized: true }`**: Next non ridimensiona le immagini (non c'è un server): vanno preparate a mano alla dimensione giusta.

> Errore tipico: caricare sul server Polimi un build fatto con `npm run build`. Il sito cerca i file in `/mimic/_next/...`, che non esistono: pagina senza stili né immagini. Rimedio: `npm run deploy:polimi`.

---

## 13. SEO, cookie, statistiche e privacy

### Motori di ricerca
- **Indirizzo canonico:** `https://www.mimic.polimi.it`, impostato in `app/layout.tsx` (`metadataBase`).
- **`sitemap.xml` e `robots.txt`:** generati al build da `app/sitemap.ts` e `app/robots.ts`. La sitemap ha 23 indirizzi (11 pagine più i 12 topic). `/lab` non è escluso da robots: è tenuto fuori dall'indice con un meta tag `noindex` nel suo layout.
- **Dati strutturati (JSON-LD):** organizzazione e sito in `app/layout.tsx`; i PI come persone in `app/team/page.tsx`.
- **Anteprima social:** `public/images/og-default.png`.
- **Google Search Console:** proprietà verificata con il meta tag in `app/layout.tsx` (`verification.google`). Controllare che la proprietà copra l'indirizzo con `www`.
- **Dominio senza `www`:** `mimic.polimi.it` reindirizza a `www.mimic.polimi.it` (risposta 301, il percorso è conservato; verificato il 12/12/2026). Lo fa la configurazione del server, non il file `public/.htaccess`, che l'hosting ignora ([sezione 14](#14-i-tre-canali-di-pubblicazione)).

### Banner cookie
`components/CookieConsent.tsx`. Due categorie: "Strictly necessary" (sempre attiva) e "Functional and Analytics" (spenta finché non si accetta). La scelta è salvata nel browser (`localStorage`, chiave `mimic-cookie-consent`), senza scadenza. Si riapre dal footer con **Privacy Settings**.

### Statistiche delle visite
`components/SiteAnalytics.tsx`. Sono statistiche proprie, senza servizi terzi.
- Registra una riga nella tabella Supabase `page_views` per ogni pagina vista: percorso, sito di provenienza (solo alla prima pagina della visita), tipo di dispositivo, un identificativo casuale di visita che dura quanto la scheda del browser. Nessun indirizzo IP, nessun cookie.
- Solo su `www.mimic.polimi.it` e `mimic.polimi.it`; mai in locale o sui mirror; mai su `/lab`; solo se il visitatore ha accettato la categoria Analytics.
- Le righe più vecchie di **13 mesi** vengono cancellate ogni notte dal database.
- Si consultano nel Lab Manager → **Site Stats** (7, 30 o 90 giorni).

### Servizi di terzi caricati dalle pagine
| Servizio | Dove | Quando si carica |
|---|---|---|
| OpenStreetMap (tasselli della mappa) | Network | All'apertura della pagina, senza consenso (dichiarato nella cookie policy) |
| Google Maps | Contact | Solo dopo il clic su "Load map" |
| Microsoft Forms | Contact | Solo se si segue il link |
| Google Fonts | Tutte | No: i font sono scaricati al build e serviti dal nostro server |

---

## 14. I tre canali di pubblicazione

| Canale | Ruolo | Come si aggiorna |
|---|---|---|
| **Polimi FTPS** → `www.mimic.polimi.it` | **Produzione** | A mano: `npm run deploy:polimi` (serve rete Polimi o VPN) |
| **GitHub** → `ringo977/mimic` | Sorgente di riferimento e mirror su GitHub Pages | `git push origin main`; il mirror si ricostruisce da solo |
| **GitLab** → `gitlab.polimi.it/DEIB/mimic` | Copia del sorgente e mirror su GitLab Pages | `bash scripts/sync-gitlab.sh "messaggio"` |

### 14.1 Polimi FTPS (produzione)

- **Server:** `131.175.186.58`, porta `2121` (host `web462.dmz.polimi.it`), utente `mimic`, cartella `htdocs-SSL/`.
- **Rete:** solo dalla rete del Politecnico o con la VPN GlobalProtect.
- **Comandi:** `npm run deploy:polimi` (build + upload) oppure `SKIP_BUILD=1 npm run sync:polimi` (solo upload di un `out/` già costruito con `build:polimi`).
- **Credenziali:** file locale `deploy.polimi.env`.

Cosa fa `scripts/deploy-polimi-ftp.sh`:
1. Legge `deploy.polimi.env`; si ferma se manca o se `lftp` non è installato.
2. Esegue `npm run build:polimi` (salvo `SKIP_BUILD=1`).
3. Toglie `.DS_Store` e `.gitkeep` da `out/`.
4. Se esiste `deploy.polimi.cert.pem`, verifica il certificato del server contro quella copia; altrimenti prosegue senza verifica, con un avviso. Il certificato del server è autofirmato: se ICT lo rinnova, la verifica fallisce e va riscaricato (comando in [sezione 3](#3-preparare-un-computer-da-zero)).
5. Prova prima a caricare in una cartella nuova e a scambiarla con quella in linea. Sul server Polimi questo **fallisce sempre** (la cartella superiore non è scrivibile), ed è normale vedere l'avviso "Swap deploy failed".
6. Ripiega su **svuota e ricarica**: cancella il contenuto di `htdocs-SSL/` e ricarica tutto `out/`. Dura 1–3 minuti, durante i quali il sito può rispondere con errori.
7. Stampa "Done". **Non controlla che il sito risponda**: farlo a mano ([sezione 15](#15-procedura-di-pubblicazione)).

Impostazioni FTPS da **non cambiare** (sono nello script):
- `ftp:ssl-protect-data false`: accesso cifrato, trasferimento dei file in chiaro. Con `true` il server rallenta a 60–300 byte al secondo.
- `ftp:passive-mode true`: richiesto dal server.
- `ftp:use-site-chmod false`, `ftp:use-mdtm false`: comandi non supportati dal server.
- `cmd:fail-exit true`: un comando fallito ferma tutto (un `cd` fallito non deve mai diventare una cancellazione nella cartella sbagliata).
- `lftp --norc`: ignora `~/.lftprc`, che potrebbe riattivare le opzioni sopra.
- Niente mirror incrementale: su una cartella remota non vuota impiega ore.

**Configurazione del server.** L'hosting ha `AllowOverride None`: il file `public/.htaccess` (reindirizzamento da `mimic.polimi.it` a `www`, intestazioni di sicurezza, pagina 404) viene caricato ma **ignorato** (verificato il 26/09/2026). Resta nel repository perché entri in funzione se ICT abilita gli override. Ciò che dipende dal server si chiede a ICT (`hosting@polimi.it`).

Stato del server al 12/12/2026, controllato con `curl -sI`:
- `https://mimic.polimi.it/...` risponde 301 verso `https://www.mimic.polimi.it/...`, conservando il percorso; `http://` passa a `https://`.
- Le risposte portano le intestazioni `Strict-Transport-Security`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`.
- Tutto questo viene dalla configurazione di ICT, non da `.htaccess`: infatti manca `Permissions-Policy`, e una pagina inesistente riceve la pagina 404 standard di Apache invece di quella del sito (`/404.html`, che pure è sul server).
- Il vecchio reindirizzamento di `mimic.polimi.it` verso GitLab Pages non esiste più: il sito è servito da `htdocs-SSL/`.

### 14.2 GitLab (copia e mirror)

- Il repository GitLab è un **monorepo**: il sito sta nella sottocartella `mimic-website/`.
- **Mai `git push` diretto.** Si usa `bash scripts/sync-gitlab.sh "messaggio"` (o `npm run sync:gitlab -- "messaggio"`).
- **Credenziali:** `deploy.gitlab.env` (token personale con `read_repository` e `write_repository`). I token scadono: alla scadenza se ne crea uno nuovo in GitLab → Preferences → Access Tokens e si aggiorna il file.

Cosa fa lo script:
1. Clona (la prima volta) o aggiorna la copia di lavoro in `.gitlab-clone/`.
2. Esporta **solo i file dell'ultimo commit** (`git archive HEAD`) e li copia in `mimic-website/`, cancellando ciò che non c'è più. Conseguenze: le modifiche non ancora committate non partono; i file ignorati da git (segreti, originali) non possono finire su GitLab.
3. Copia `scripts/gitlab-ci.root.yml` come `.gitlab-ci.yml` nella radice del monorepo. La CI di GitLab si modifica quindi **solo** in `scripts/gitlab-ci.root.yml`.
4. Fa commit e push; se non è cambiato nulla, esce dicendolo.

**Pipeline GitLab** (a ogni push su `main`): `build` (basePath vuoto, `noindex`) e `pages` (pubblica il mirror). Limite: sito sotto i **100 MB**.
- L'unico runner del progetto è `gitlab-runner` sul Mac di Marco: le pipeline girano solo quando quel Mac è acceso. Chi subentra registra un proprio runner (GitLab → Settings → CI/CD → Runners) o accetta un mirror non aggiornato.
- Il job `deploy_ftp` (manuale) esiste ma non è usato: il deploy in produzione si fa dal proprio computer.
- I domini personalizzati sono disattivati sull'istanza GitLab del Politecnico: il mirror resta all'indirizzo `*.pages.gitlab.polimi.it`.

### 14.3 GitHub (sorgente e mirror)

- **Repository:** `github.com/ringo977/mimic`, ramo `main`. È **pubblico**.
- **GitHub Pages:** `ringo977.github.io/mimic/`, servito dal ramo `gh-pages`.
- **Workflow `deploy-github-pages.yml`:** a ogni push su `main` installa (Node 20), esegue `npm run build` e pubblica `out/` su `gh-pages` (1–2 minuti). **Non parte** se il push tocca solo `scripts/`, `updates/`, file `.md` o `.rtf`. Si può avviare a mano da GitHub → Actions → "Deploy to GitHub Pages" → Run workflow.
- **Workflow `keep-supabase-alive.yml`:** ogni giorno alle 08:00 UTC ([sezione 22](#22-automazioni)).
- **Secret del repository** (Settings → Secrets and variables → Actions): `SUPABASE_URL`, `SUPABASE_ANON_KEY`.
- GitHub **disattiva i workflow pianificati dopo 60 giorni senza attività** nel repository: se non si fanno push per due mesi, riattivare il keep-alive dalla scheda Actions.

### Script npm

| Script | Cosa fa |
|---|---|
| `npm run dev` | Anteprima su `http://localhost:3000` |
| `npm run build:polimi` | Build di produzione (basePath vuoto) |
| `npm run deploy:polimi` | Build + upload FTPS in produzione |
| `npm run sync:polimi` | Solo upload FTPS dell'`out/` esistente |
| `npm run sync:gitlab` | Copia su GitLab |
| `npm run build` | Build per GitHub Pages (basePath `/mimic`) |
| `npm run publish:github` | Build + push manuale su `gh-pages` (riserva: lo fa già il workflow) |
| `npm run publish:all` | `publish:github` + `deploy:polimi` + `sync:gitlab` |
| `npm run lint` | Controllo ESLint |

---

## 15. Procedura di pubblicazione

### Quale procedura per quale modifica

| Ho cambiato | Cosa serve |
|---|---|
| Contenuti (`data/`, `public/`) o codice (`app/`, `components/`, `lib/`), compreso il codice del Lab Manager | Procedura completa qui sotto |
| Solo documentazione (`.md`) o script SQL | Commit, push, sync GitLab. Nessun deploy FTPS |
| Dati del Lab Manager (dall'app) | Nulla: sono già nel database |
| Database (uno script SQL nuovo) | Eseguire lo script nel SQL Editor di Supabase ([sezione 26](#26-script-sql)); poi commit dello script |

### Procedura completa

```bash
cd "/percorso/del/progetto/mimic"

# 1. Validare i JSON modificati
node -e "JSON.parse(require('fs').readFileSync('data/news.json','utf8')); console.log('OK')"

# 2. Build di produzione. Se fallisce, fermarsi e correggere.
npm run build:polimi
du -sh out/                       # deve restare ben sotto 100 MB

# 3. Commit e push su GitHub (prima del sync GitLab: lo script esporta l'ultimo commit)
git status                        # nessun file segreto, nessun originale pesante
git add data/news.json public/images/news/Evento2027/
git commit -m "Add news: ..."
git push origin main

# 4. Copia su GitLab
bash scripts/sync-gitlab.sh "Add news: ..."

# 5. Produzione (rete Polimi o VPN GlobalProtect attiva)
SKIP_BUILD=1 npm run sync:polimi

# 6. Verifica: tutte e tre devono rispondere 200
for p in / /news/ /lab/; do
  curl -s -o /dev/null -w "%{http_code}  $p\n" "https://www.mimic.polimi.it$p"
done
```

Poi aprire il sito in una finestra anonima (o con Cmd+Shift+R) e guardare la pagina modificata.

**Controlli se qualcosa non torna**
- Il sorgente della pagina deve richiamare `/_next/...` e non `/mimic/_next/...`.
- `/lab/` deve aprirsi (non 403).
- Se si vede la versione vecchia è la cache del browser.

**Tornare indietro.** Sul server non restano versioni precedenti. Per annullare una pubblicazione: `git revert <commit>` (o correggere), poi di nuovo build e deploy.

**Attenzione al passo 2 → 5.** `SKIP_BUILD=1` carica l'`out/` che c'è: deve essere stato costruito con `build:polimi` **dopo** l'ultima modifica. In dubbio, usare `npm run deploy:polimi`, che ricostruisce.

---

## 16. Lab Manager: panoramica

Applicazione interna per la gestione del laboratorio, all'indirizzo `/lab`. È indipendente dai contenuti pubblici.

**Come è fatta**
- È una sola pagina che gira interamente nel browser (`components/lab/LabApp.tsx`, caricata senza rendering lato server). Le "pagine" del menu sono stati interni, non indirizzi: ricaricando si torna alla Home.
- Parla direttamente con Supabase (`lib/supabase.ts`) usando la chiave pubblica del progetto; cosa ciascuno può leggere o scrivere lo decide il database.
- **I dati si caricano una volta, all'ingresso.** Non c'è aggiornamento in tempo reale: per vedere le modifiche fatte da altri si ricarica la pagina. Prima di confermare una prenotazione l'app rilegge comunque lo stato dal server.
- Le modifiche compaiono subito a schermo e vengono poi confermate dal server. Se il server rifiuta o la rete cade, compare un **banner rosso** in basso ("the change was NOT saved to the server") con il pulsante Reload. Se fallisce il caricamento iniziale il banner dice di **non fare modifiche** e ricaricare.
- Il registro delle attività carica le ultime 500 righe.
- Non è una PWA, non ha notifiche push, non ha scadenza della sessione per inattività.

**Dove stanno le regole.** Ogni regola esiste due volte:
- nel **browser**, per mostrare o nascondere pulsanti e dare messaggi chiari: `data/lab-data.ts` (matrice dei permessi, regole di prenotazione, valutazione delle assenze) e alcuni controlli in `LabContext.tsx` e nelle pagine;
- nel **database**, che è quello che conta davvero: funzioni, trigger e policy definite dagli script SQL ([sezione 25](#25-database-tabelle-funzioni-trigger)).

Chi cambia una regola deve cambiarla **in entrambi i posti**, altrimenti l'app mostra un pulsante che il server poi rifiuta (o viceversa). Dopo una modifica ai permessi vanno rigenerati anche il documento dei permessi e la guida utente ([sezione 21](#21-compiti-ricorrenti-dellamministratore)).

**Cosa resta nel browser** (`localStorage`): la sessione di accesso; una copia degli orari di prenotazione; la scelta giorno/settimana del calendario; gli avvisi sulle assenze già letti. Tutto il resto è in Supabase.

**Uscita di emergenza.** Se il browser resta bloccato su una sessione vecchia: aprire `https://www.mimic.polimi.it/lab/?switch_account=1`. Cancella la sessione salvata e riporta al login.

**Pubblicare una modifica al Lab Manager**
- Solo codice (`components/lab/`, `lib/`, `data/lab-data.ts`): procedura completa della [sezione 15](#15-procedura-di-pubblicazione). Gli utenti la vedono al primo ricaricamento.
- Codice + database: scrivere lo script SQL in modo che sia compatibile con l'app già in linea, eseguirlo, poi pubblicare il codice. Provare prima lo script su un Postgres usa-e-getta ([sezione 26](#26-script-sql)).

---

## 17. Accesso e account

### Chi può entrare
Entra chi ha **entrambe** le cose:
1. una riga nell'anagrafica del Lab Manager (tabella `lab_users`) con stato attivo;
2. un account di accesso (Supabase Auth) con **la stessa e-mail**.

Il collegamento tra le due avviene da solo al primo accesso. Chi ha un account ma non è in anagrafica, o è archiviato come alumni, vede "Access denied" e viene disconnesso.

### Creare l'account (percorso normale)
1. Qualcuno autorizzato registra la persona: **Users → Add member** (PI, Lab Manager, Project Manager, Admin) oppure **Users → Add student** (ogni supervisore, da dottorando in su, per i propri tesisti e ospiti).
2. L'app mostra un **codice di registrazione** di 6 caratteri. Lo vedono solo gli amministratori e il supervisore della persona; resta leggibile nella scheda della persona ("No login yet. Registration code ...") finché l'account non è stato creato.
3. La persona apre `/lab`, sceglie **Create account**, inserisce e-mail, password (due volte) e codice. Entra subito, senza e-mail di conferma.

Il database rifiuta qualunque registrazione senza e-mail registrata e codice giusto: aprire le iscrizioni non apre la porta a estranei.

### Password
Almeno 8 caratteri, con una maiuscola, una minuscola e una cifra.
- **Cambiarla:** menu in basso a sinistra → **Change password**.
- **Dimenticata:** nella pagina di login, **Forgot password?** porta a `/lab/reset-password`: si riceve un link via e-mail e si sceglie la nuova password (chi ha la 2FA deve inserire anche il codice). L'e-mail è spedita da Supabase: se in Supabase non è configurato un server di posta proprio (Authentication → Emails → SMTP), il servizio predefinito ne manda pochissime all'ora e può non consegnare a chi non fa parte del progetto. Se il link non arriva: [sezione 21](#21-compiti-ricorrenti-dellamministratore), "Password dimenticata".

### Verifica in due passaggi (2FA)
Con un'app di autenticazione (Google Authenticator, Microsoft Authenticator, Authy...).
- **Obbligatoria** per: chi ha il flag Admin e i ruoli Administrator, PI, Lab Manager, Project Manager (affiliazione MiMic Lab). Senza, non si entra.
- **Facoltativa** per gli altri: la schermata di attivazione compare a ogni accesso finché non la attivano, con "Skip for now".
- Una volta attivata, il codice è chiesto a ogni nuovo accesso.
- Il database rifiuta le operazioni da amministratore, da gestore delle prenotazioni e da approvatore se la sessione non ha superato la 2FA.

### Uscire
**Logout** chiude la sessione solo su quel dispositivo.

### Impostazioni necessarie in Supabase
In Dashboard → Authentication (da ricontrollare dopo ogni intervento sulla dashboard):
- **Allow new users to sign up: ON** e **Confirm email: OFF**. Servono a "Create account". La protezione è il codice di registrazione, non la conferma via e-mail.
- Lunghezza minima della password: 8.
- Verifica in due passaggi TOTP: attiva.
- **URL Configuration → Redirect URLs:** `https://www.mimic.polimi.it/lab/reset-password`, `https://mimic.polimi.it/lab/reset-password`, `https://ringo977.github.io/mimic/lab/reset-password`. Senza, il link di recupero della password non torna all'app.

---

## 18. Ruoli, affiliazioni e permessi

Ogni persona ha un **ruolo**, un'**affiliazione** e, a parte, un eventuale **flag Admin**.

**Ruoli:** Administrator (`admin`), Principal Investigator (`pi`), Researcher (`researcher`), Lab Manager (`lab_manager`), Project Manager (`project_manager`), Post-Doc (`postdoc`), PhD Student (`phd`), MSc Student (`msc`), Guest (`guest`).

**Affiliazioni:** MiMic Lab, DEIB, POLIMI, Biomech, BiomimX, Th-Lab, ATTiC, External.

### Ruolo effettivo
I permessi non dipendono dal ruolo scritto, ma dal **ruolo effettivo**:

| Affiliazione | Ruolo effettivo |
|---|---|
| MiMic Lab | Il proprio ruolo |
| BiomimX | Sempre PhD Student, qualunque sia il ruolo |
| Tutte le altre | Sempre MSc Student, qualunque sia il ruolo |

A schermo resta visibile il ruolo vero. Stessa regola nel database (`lab_effective_role`).

### Matrice dei permessi (per ruolo effettivo)

| Permesso | Admin | PI | Researcher | Lab Manager | Project Manager | Post-Doc | PhD | MSc | Guest |
|---|---|---|---|---|---|---|---|---|---|
| Prenotare strumenti | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | – |
| Prelevare reagenti | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | –¹ | – |
| Aggiungere e modificare reagenti | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | –² | – | – |
| Gestire le fiale (azoto, −80) | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | – | – |
| Chiedere acquisti (Wishlist) | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | – | – |
| Approvare o rifiutare acquisti | ✔ | ✔ | – | – | – | – | – | – | – |
| Segnare ordinato / consegnato | ✔ | ✔ | – | ✔ | – | – | – | – | – |
| Vedere l'Activity Log | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | – | – | – |
| Pagina Database | ✔ | ✔ | – | ✔ | – | – | – | – | – |
| Esportare dati (CSV) | ✔ | ✔ | – | ✔ | ✔ | – | – | – | – |
| Admin Panel e Site Stats | ✔ | ✔ | – | ✔ | ✔ | – | – | – | – |

¹ Gli MSc (e gli esterni, che valgono come MSc) possono prelevare dagli articoli marcati "Students may withdraw". I Guest mai.
² Chi è indicato come responsabile di un articolo può modificarne la scheda e ricaricarlo, qualunque sia il ruolo.

### Regole che non stanno nella matrice

| Regola | Chi |
|---|---|
| **Gestire le prenotazioni di tutti** (modificare, cancellare, autorizzare le ore extra, prenotare nei giorni di chiusura, saltare limiti e orizzonte) | Flag Admin, oppure Admin, PI, Lab Manager, Project Manager |
| Gestire le prenotazioni di **uno strumento** e autorizzarne le ore extra | Anche il responsabile di quello strumento |
| **Approvare le assenze** | Flag Admin, oppure Admin, PI |
| **Chiedere assenze** | Solo affiliazione MiMic Lab, esclusi MSc e Guest |
| Vedere il calendario delle assenze | Tutti tranne MSc e Guest del MiMic Lab |
| **Accedere agli stock riservati** (reagenti di tipo Stock) | I responsabili dell'articolo; flag Admin; Admin, PI, Lab Manager |
| Cambiare classificazione, responsabili e quantità di un reagente dalla scheda | Chi gestisce le prenotazioni di tutti (vedi sopra) |
| **Registrare i training** (Microfabrication, Biological) | Flag Admin, oppure Admin, PI, Researcher, Lab Manager, Project Manager |
| **Concedere una certificazione** | Flag Admin, Admin, PI, Lab Manager, Project Manager: qualunque. Post-Doc e Researcher: solo quelle degli strumenti di cui sono responsabili. Gli altri mai |
| Modificare la propria scheda di training e certificazioni | Solo PI e Admin |
| **Aggiungere persone** | "Add member" (ogni ruolo tranne Admin e PI): chi ha l'Admin Panel. "Add student" (MSc e Guest, con sé stessi come supervisore): da PhD in su |
| Dare o togliere il flag Admin | Dall'Admin Panel; sulla riga di un PI solo un altro PI |
| Ricevere il recap e-mail | Chi gestisce le prenotazioni, i responsabili di strumenti, i responsabili di reagenti |

### Il flag Admin
È una spunta separata dal ruolo (`is_admin`). Dà: Admin Panel e Site Stats, gestione di tutte le prenotazioni, approvazione delle assenze, accesso agli stock, concessione di training e certificazioni, 2FA obbligatoria. **Non** dà: approvazione degli acquisti (riservata al ruolo PI o Admin), Activity Log, pagina Database, export. Archiviando una persona come alumni il flag viene tolto.

Un ruolo vale per intero solo con affiliazione MiMic Lab: un "Lab Manager" con affiliazione DEIB ha i permessi di un MSc, salvo flag Admin.

### Documento dei permessi
Esiste una versione stampabile in inglese (`MiMic-Lab-Manager-permissions.pdf` e `.docx`, in `assets-originals/import-2026-09/`), generata da `tools/build_permissions_doc.py`. Va rigenerata quando cambia la matrice.

---

## 19. Le pagine del Lab Manager

**Menu laterale**, nell'ordine: Home · Instruments · Reagents · Cryo · Wishlist · Manuals · Users · Absences · Activity Log · Database · Site Stats · Admin Panel. Ogni voce compare solo a chi ha il permesso ([sezione 18](#18-ruoli-affiliazioni-e-permessi)). In basso: **Change password**, **E-mail recap** (solo per chi lo riceve), **Logout**. Su telefono: menu a scomparsa e barra in basso con le prime cinque voci.

### 19.1 Home
- Saluto con ruolo, numero di certificazioni e progetti.
- **Avvisi sulle assenze:** proprie richieste in attesa, decisioni degli ultimi 30 giorni, e per chi approva il numero di richieste da valutare.
- Riquadri riassuntivi: prenotazioni di oggi, reagenti sotto soglia, fiale, acquisti in attesa, manuali.
- **Bookings awaiting your authorization:** per chi gestisce le prenotazioni e per i responsabili di strumento, con Authorize e Refuse (Refuse cancella la prenotazione senza chiedere conferma).
- **Calendario**, in due viste (la scelta resta memorizzata nel browser):
  - **Day Overview:** una riga per strumento, le ore in orizzontale; filtri per categoria, preferiti, "Your bookings", "Only booked". Clic su uno spazio vuoto = nuova prenotazione; clic su una prenotazione = dettagli.
  - **Weekly Calendar:** sette giorni. Su computer si trascina per creare, spostare, allungare o accorciare. Su telefono (schermo fino a 640 px) diventa una vista a tre giorni, tutta a tocco, senza trascinamento.
- Fasce fuori dall'orario lavorativo in ambra; giorni di chiusura tratteggiati in rosso con "closed"; prenotazioni in attesa tratteggiate con una clessidra.
- **Finestra della prenotazione:** dettagli, modifica, cancellazione (per una serie: "Only this day" o "Whole series"), "Authorize this booking" per chi può, e **Add to Google Calendar**, che apre un evento già compilato nel calendario personale. È un semplice link: non sincronizza nulla.
- My Bookings Today, Alerts (reagenti sotto soglia, acquisti in attesa), Documents Available, All Bookings Today.

### 19.2 Instruments (prenotazioni)

**Elenco:** ricerca per nome, filtri per tipo e per stanza, stella per i **preferiti** (salvati sul proprio profilo), lucchetto se manca la certificazione.

**Scheda di uno strumento:** calendario del mese con l'occupazione, griglia della settimana, elenco orario del giorno con i posti liberi. Da qui si prenota e si cancella; per **modificare** una prenotazione esistente si usa il calendario della Home.

**Regole generali** (Admin Panel → Hours)
- Calendario aperto 07:00–21:00, orario lavorativo 09:00–19:00, intervalli di 30 minuti (in alternativa 60). Sono valori modificabili.
- Fuori dall'orario lavorativo si può prenotare: la prenotazione è marcata "extra hours".
- Non si prenota nel passato (chi gestisce le prenotazioni di tutti può farlo dal calendario della Home).
- **Giorni di chiusura del Politecnico:** nessuno può prenotare, tranne chi gestisce le prenotazioni di tutti. Una prenotazione già presente può solo essere accorciata o cancellata.

**Regole per strumento** (Admin Panel → Instruments → Booking rules). Se un campo è vuoto, la regola non c'è.

| Regola | Effetto |
|---|---|
| Fixed slots | Si prenota solo in fasce prestabilite (es. 08–11, 11–14, 14–17, 17–20) |
| Seats | Numero di persone in contemporanea (predefinito 1) |
| Max per week | Numero massimo di prenotazioni per persona nella settimana (lunedì–domenica) |
| Max hours per day | Ore massime per persona al giorno |
| Booking horizon | Quanti giorni in anticipo si può prenotare, in generale e per gruppo: studenti e ospiti; dottorandi, post-doc e ricercatori; staff |
| Slot already started can still be booked | Una fascia già iniziata resta prenotabile fino alla fine |
| Outside working hours need authorization | Le prenotazioni fuori orario restano **in attesa** finché non le autorizza il responsabile dello strumento o chi gestisce le prenotazioni |
| Multi-day | Il modulo offre "until": più giorni di seguito |
| Note | Testo mostrato a chi prenota |
| Requires certification | Prenota solo chi ha la certificazione indicata (quella dello strumento o una condivisa, come per le cappe Biosafety) |

Chi gestisce le prenotazioni di tutti non è soggetto a limiti settimanali, giornalieri e di orizzonte; i posti disponibili valgono per tutti. I valori reali di ogni strumento (per esempio la cappa PDMS) sono nel database e si leggono e si cambiano dall'Admin Panel.

**Chi può modificare o cancellare**
- Chi gestisce le prenotazioni, e il responsabile per il proprio strumento: sempre.
- Il titolare: solo prenotazioni future. Di una prenotazione in corso può solo cambiare l'ora di fine ("Update end"). Quelle concluse non si toccano.

**Prenotazioni su più giorni.** Solo sugli strumenti con Multi-day e senza fasce fisse. Due modalità: **Continuous** (dal primo giorno all'ora di inizio fino all'ultimo all'ora di fine, giorni intermedi interi) e **Same hours every day**. "Skip weekends" è attivo in partenza; i giorni di chiusura vengono saltati. Massimo circa un mese. È tutto o niente: se un giorno non è disponibile non viene prenotato nulla.

### 19.3 Reagents (magazzino)

Nel menu "Reagents", titolo della pagina "Reagent Stock"; nell'Admin Panel la scheda corrispondente si chiama "Consumables".

**Categorie:** Cell Culture, Cell Culture Media, Biochemistry, Molecular Biology, Primary Antibodies, Secondary Antibodies, Primers & Probes, Chemicals, Plasticware, Microfabrication, Gases & Liquids.

**Tipi di articolo**
- **Item:** articolo normale.
- **Stock:** scorta riservata ai suoi responsabili (lucchetto). Gli altri vedono "Responsibles only".
- **Working solution:** aliquota preparata da uno stock, collegata a esso.

**Viste:** **Items** (schede con barra della scorta, posizione, lotto, scadenza, responsabili) e **By unit** (si sceglie un frigorifero o un armadio e si vedono i ripiani dall'alto in basso, le due ante se ci sono, i box e gli articoli sciolti).

**Posizione di un articolo:** unità → anta (solo unità a due ante) → ripiano (1 = il più alto) → box → eventuale dettaglio.

**Azioni**

| Azione | Chi |
|---|---|
| **Withdraw** (prelievo, con scopo e progetto) | Chi ha il permesso di prelievo; MSc ed esterni solo sugli articoli "Students may withdraw"; sugli stock solo i responsabili, Admin, PI, Lab Manager |
| **Restock** | Chi può aggiungere reagenti, o un responsabile dell'articolo |
| **Prepare working solution** (toglie da uno stock e aggiunge a un'aliquota, in un'unica operazione) | Chi può prelevare e aggiungere, e ha accesso ad almeno uno stock |
| New / Edit / QR | Chi può aggiungere reagenti, o un responsabile dell'articolo |
| Interruttore "Students may withdraw" | Chi gestisce le prenotazioni di tutti, o un responsabile; mai sugli stock |
| Correggere la quantità, cambiare tipo e responsabili | Solo chi gestisce le prenotazioni di tutti; gli altri cambiano le quantità solo con Withdraw e Restock |
| History | Tutti |

- Prelievi e ricariche sono registrati dal server in un'unica operazione: due persone che prelevano insieme non si sovrascrivono, e la riga nel registro la scrive il database.
- **Scorta bassa:** triangolo di avviso quando la quantità è pari o inferiore alla soglia ("Alert at"); gli articoli sotto soglia compaiono anche in Home e nel recap e-mail.
- **Scadenza:** in rosso se mancano meno di 60 giorni o è passata. Non blocca i prelievi.
- **Etichetta QR:** dal pulsante QR si stampa l'etichetta o si scarica il PNG. Inquadrandola con il telefono si apre il Lab Manager sull'articolo, con la finestra di prelievo già aperta (dopo il login). Il QR contiene l'indirizzo del sito su cui è stato generato: generarlo sempre dalla produzione.
- **History → Consumption:** grafico dei prelievi per settimana, tabella per persona, export CSV per chi può esportare. I dati partono dal 28/09/2026, quando è iniziato lo storico.

**Anticorpi**
- Gli articoli delle categorie anticorpi hanno campi dedicati: tipo (primario, secondario, colorante, coniugato FACS), specie ospite, specie bersaglio, classe Ig, fluoroforo, antigene, clone. **Detect from name** li ricava dal nome commerciale; alla registrazione l'app prova a leggerli da sola.
- La scheda mostra la sintesi (per esempio "Goat anti-Mouse · IgG1 · AF-488") con un'etichetta colorata per banda di emissione; ricerca e filtri capiscono "anti-mouse", "igg1", "647", "far-red".
- **Build a panel:** aiuta a comporre un pannello di immunofluorescenza con quello che c'è in magazzino. **From targets**: si scelgono fino a cinque primari o coloranti e l'app propone per ciascuno un secondario compatibile su una banda libera. **From colours**: si parte dalle bande (3–5). Segnala bande doppie, reattività crociate, scorte esaurite. Non modifica nulla; "Copy panel as text" copia il risultato. Le bande sono indicative: controllare sempre i filtri del microscopio.
- Un anticorpo entra nei pannelli solo se i suoi campi sono compilati; le schede incomplete mostrano "not in IF panel".

### 19.4 Cryo (azoto e −80)

**Struttura:** unità (dewar o congelatore) → box → posizioni. Solo i dewar hanno i rack; ogni box ha la sua griglia. Una posizione contiene una sola fiala: lo garantisce il database.

- **Find vials:** per linea cellulare, passaggio, numero minimo di cellule, chi ha congelato.
- **Find space for a batch:** trova i box con abbastanza posti liberi.
- **Conservare:** clic su una posizione vuota, o "Select many" per un lotto. Campi obbligatori: linea cellulare, cellule per fiala (accetta "1.25M", "950K"), passaggio. "Frozen by" è sempre chi registra.
- **Prelevare:** chiunque abbia il permesso sulle fiale può prelevare qualunque fiala. Si può indicare il motivo (Thawed for an experiment, Thawed for expansion, Contaminated, Discarded, Given to another lab) e una nota. La fiala esce dall'elenco e resta una riga nel registro.
- **Le fiale non si spostano né si modificano:** si preleva e si registra di nuovo.
- **All Vials:** elenco completo, ordinabile. **Withdrawn vials:** le ultime 500 fiale prelevate, con chi e perché.
- **Colori:** una fiala prende il colore del tipo cellulare il cui nome (o un suo sinonimo) compare nel nome della linea. I tipi si definiscono in Admin Panel → Cryo.
- "History of this vial" è visibile a tutti.

### 19.5 Wishlist (acquisti)

**Richiesta:** nome, fornitore, **progetto** e **motivazione** sono obbligatori; poi tipo (Reagent, Antibody, Cells, Consumable, Equipment), urgenza, codice, costo, quantità, la spunta "Already discussed with the PI".

**Percorso di una richiesta**

| Passaggio | Chi |
|---|---|
| In attesa → **Approve** / **Reject** | PI o Admin (ruolo, non flag) |
| In attesa → **Ask for more info** (con una domanda): la richiesta esce dalla coda finché il richiedente non risponde con "Save & resubmit" | PI o Admin; risponde il richiedente |
| Rifiutata → **Reopen** | PI o Admin |
| Approvata → **Mark as Ordered** | PI, Admin, Lab Manager |
| Ordinata → **Delivered — Stock to Inventory** (crea l'articolo in magazzino o lo somma a uno esistente) | PI, Admin, Lab Manager |
| Ordinata, tipo Cells → **Mark as Delivered** (le fiale si registrano poi da Cryo) | PI, Admin, Lab Manager |

- Il richiedente può modificare e cancellare la propria richiesta finché è in attesa o in sospeso.
- "Stock to Inventory" crea l'articolo con scadenza "oggi + un anno" e soglia 1: sono valori provvisori, da correggere sulla scheda.
- Ricerca libera, filtri per stato, richiedente e progetto; totali che seguono i filtri; export CSV della vista filtrata per chi può esportare.

### 19.6 Manuals
Elenco di protocolli, manuali, schede di sicurezza e documenti, con ricerca e download. I PDF stanno in uno spazio privato: il link di download vale un'ora. **Caricare, modificare e cancellare si fa solo dall'Admin Panel → Manuals.**

### 19.7 Users
Rubrica del laboratorio, visibile a tutti: attivi e alumni, ricerca, filtro per ruolo. La scheda di ciascuno mostra e-mail, periodo, supervisore, persone seguite, training, certificazioni, progetti. Da qui:
- **Add member / Add student** ([sezione 17](#17-accesso-e-account));
- chi può concede o revoca **training e certificazioni** direttamente dalla scheda (data di oggi);
- amministratori e supervisore vedono il codice di registrazione di chi non ha ancora creato l'account.

Il codice persona Polimi compare solo nell'Admin Panel.

### 19.8 Absences (assenze e smart working)

**Tipi:** Short leave (ore), Day(s) off (1–2 giorni), Vacation (più di 2 giorni), Smart working (giornata intera, mattina 9–13 o pomeriggio 14–18), Sick leave, Trip / conference.

**Approvazione.** Alla richiesta l'app calcola se è approvata in automatico o deve passare da un approvatore, e mostra il perché. Il database rifà lo stesso calcolo: non ci si può auto-approvare.

| Tipo | Regola (valori predefiniti, modificabili in Admin Panel → Absences) |
|---|---|
| Sick leave | Sempre registrata, anche a posteriori |
| Short leave, Trip | Registrate, salvo i guard-rail sotto |
| Day(s) off | Automatica se fino a 2 giorni lavorativi, con almeno 2 giorni lavorativi di preavviso, e non attaccata ad altri giorni propri che la allungherebbero |
| Vacation | Sempre da approvare; serve il campo handover |
| Smart working | Automatico se dichiarato entro il venerdì della settimana prima, al massimo 4 giorni al mese (mezza giornata = 0,5), un giorno alla volta |
| Guard-rail | Periodi riservati (blackout) e più di 3 persone assenti lo stesso giorno mandano la richiesta in approvazione |

- I giorni lavorativi sono lunedì–venerdì; le festività e i giorni di chiusura non sono considerati nel conteggio.
- **Chi approva:** PI, Admin, flag Admin. Vede "Awaiting your approval" con tutti gli elementi per decidere, e il numero di richieste sulla voce di menu.
- **Calendari "Who's out":** mese e settimana, con le richieste in attesa tratteggiate.
- **Cancellare:** ognuno cancella le proprie richieste non ancora concluse. Una richiesta non si modifica: si cancella e si rifà.
- Le assenze approvate compaiono anche su Google Calendar ([sezione 22](#22-automazioni)).
- La policy stampabile è `docs/policy-assenze.html` (bozza di luglio 2026: alcune parti sono superate da quanto descritto qui).

### 19.9 Activity Log e Database
- **Activity Log:** le ultime 500 operazioni (prenotazioni, magazzino, fiale, acquisti, assenze, modifiche amministrative), con ricerca, filtri ed export CSV. Per risalire più indietro: lo storico per riga ([sezione 23](#23-backup-storico-e-ripristino)) o il SQL Editor.
- **Database:** tabelle di prenotazioni, reagenti, fiale e acquisti con export CSV.

### 19.10 Site Stats
Statistiche del sito pubblico: pagine viste e visite, andamento per giorno, pagine più viste, provenienze, dispositivi, su 7, 30 o 90 giorni. Conta solo i visitatori che hanno accettato le statistiche nel banner cookie.

---

## 20. Admin Panel

Si apre dal menu (chi ha il permesso: [sezione 18](#18-ruoli-affiliazioni-e-permessi)). Ha tredici schede in cinque gruppi. Dentro il pannello tutte le schede sono visibili; se un'operazione non è permessa a chi la tenta, il server la rifiuta e compare il banner rosso.

| Gruppo | Scheda | Cosa si fa |
|---|---|---|
| Organization | **Users** | Anagrafica: aggiungere, modificare, archiviare come alumni, riattivare, cancellare; flag Admin (★); ricerca e filtri; scheda completa con codice persona |
| | **Projects** | Progetti (nome, descrizione, attivo o concluso). Cancellando un progetto lo si toglie a tutti i membri |
| | **Certs** | Certificazioni, ciascuna legata a uno strumento. Vista a matrice persone × certificazioni per concederle con un clic |
| Infrastructure | **Locations** | Stanze: nome, edificio, piano, codice vano Polimi, note |
| | **Instruments** | Strumenti: dati generali, inventario, manutenzione programmata, **Booking rules**, certificazione richiesta, responsabile; registro delle manutenzioni; riquadro "Multi-day booking" |
| | **Storage** | Frigoriferi, congelatori, dewar, armadi; numero di ripiani e ante; gestione dei **Boxes** (creazione in blocco o singola) |
| Inventory | **Consumables** | Tutto il magazzino in tabella: aggiungere, modificare, cancellare, import ed export CSV |
| | **Cryo** | Tutte le fiale; tipi cellulari e colori; import ed export CSV |
| Docs & Schedule | **Manuals** | Documenti con un PDF ciascuno (solo PDF, massimo 50 MB) |
| | **Calendar** | Tutte le prenotazioni di un giorno, in sola lettura |
| | **Hours** | Orari di prenotazione e **giorni di chiusura del Politecnico** |
| | **Absences** | Soglie della policy assenze e periodi riservati |
| System | **Backup** | Export e ripristino del database, storico e recupero, backup dei PDF ([sezione 23](#23-backup-storico-e-ripristino)) |

### Note sulle schede

**Users**
- Nuova persona: nome, e-mail, ruolo, affiliazione, codice persona, data di inizio, supervisore (per MSc e Guest), training, flag Admin, sigla (massimo 4 caratteri), progetti, certificazioni con date.
- **Archive as Alumni:** cancella le prenotazioni da oggi in poi, segna la data di fine, toglie il flag Admin, **elimina l'account di accesso**. Lo storico resta. È la strada normale quando qualcuno lascia il laboratorio.
- **Reactivate:** riporta la persona tra gli attivi; dovrà rifare "Create account" con il codice nuovo che compare nella sua scheda ([sezione 21](#21-compiti-ricorrenti-dellamministratore)).
- **Delete permanently:** cancella la riga e l'account. Preferire l'archiviazione.
- I messaggi di conferma ricordano ancora di disattivare l'account in Supabase: non serve più, lo fa il database.

**Instruments**
- Stato della manutenzione: Overdue, Due soon (entro 30 giorni), OK, calcolato dalla data della prossima manutenzione.
- Registro delle manutenzioni: data, tipo (Scheduled, Repair, Calibration, Inspection), descrizione, eseguita da, costo, note.
- **Cancellare uno strumento cancella anche tutte le sue prenotazioni**, passate e future, e il registro delle manutenzioni.
- Non esiste uno stato "fuori servizio": per bloccare uno strumento si crea una prenotazione che copre il periodo.

**Storage**
- Solo i dewar hanno rack; le altre unità hanno ripiani e ante.
- Un box 1×1 è un contenitore per reagenti; un box con griglia più grande è un portafiale.
- Un box che contiene fiale non si può cancellare. Cancellare un'unità rimuove le sue fiale (con riga nel registro) e scollega i reagenti.

**Hours**
- "Save hours" salva orari e durata degli intervalli.
- I giorni di chiusura (dal, al, etichetta) si salvano subito, all'aggiunta o alla rimozione. Per ogni chiusura l'elenco mostra le prenotazioni già presenti in quei giorni: **non vengono cancellate**, vanno gestite a mano.

**Absences**
- Cinque soglie: giorni approvati in automatico, preavviso, giorni di smart working al mese, giorni consecutivi di smart working, persone assenti insieme.
- Periodi riservati con etichetta.

### Import ed export CSV

Ogni scheda con dati ha **Export CSV**, **Import CSV** e **Download example template**. Partire sempre dal modello scaricato.

| Scheda | Colonne dell'import |
|---|---|
| Users | Name, Email, Role, Affiliation, Admin, Abbreviation, Person Code, Start Date, Supervisor, Certifications, Projects |
| Projects | Name, Description, Status |
| Certs | Name, Instrument, Description |
| Locations | Name, Building, Floor, Room Code, Notes |
| Instruments | Name, Category, Location, S/N, Manufacturer, Model, Purchase Date, Next Maintenance, Cert, Icon, Responsible |
| Storage | Name, Type, Temperature, Model, Location, Racks, Boxes/Rack, Grid Rows, Grid Cols, Shelves, Doors |
| Consumables | Name, Category, Stock, Max, Unit, Supplier, Cat#, Storage Unit, Door, Shelf, Box, Expiry, Alert, Lot, Owner, Notes, Kind, From Stock, Responsible |
| Cryo | Cell Line, Passage, Cells, Storage Unit, Rack, Box, Row, Col, Stored By, Date, Notes |
| Manuals | Title, Category, Description, Instrument, Updated, Uploaded By (i PDF non si importano) |

Cose da sapere prima di importare:
- Il file deve essere separato da **virgole**. Excel in italiano salva con il punto e virgola: in quel caso le colonne non vengono riconosciute. Usare Numbers, LibreOffice o Google Sheets, oppure cambiare il separatore.
- Le righe vengono salvate **una alla volta**: se l'import si interrompe a metà, la prima parte è già dentro.
- **Users:** una e-mail già presente viene aggiornata senza duplicati (certificazioni e progetti si sommano; nome, ruolo, affiliazione e flag restano com'erano). Certificazioni e progetti devono già esistere; più valori si separano con `;`.
- **Consumables:** non c'è controllo dei doppioni: ogni riga crea un articolo nuovo. Non reimportare un export per "aggiornare".
- **Cryo:** riga e colonna partono da 0; unità e box devono esistere; una posizione occupata viene saltata; le fiale risultano registrate da chi importa.
- L'ordine giusto per un caricamento iniziale: Locations → Instruments → Certs → Users → Storage → Consumables → Cryo.

---

## 21. Compiti ricorrenti dell'amministratore

### Persone

**Nuovo membro (staff, post-doc, dottorando)**
1. Users → **Add member**: nome, e-mail istituzionale, ruolo, affiliazione, data di inizio.
2. Comunicare alla persona il codice di registrazione e l'indirizzo `https://www.mimic.polimi.it/lab/`, con la guida utente (PDF).
3. Dopo il primo accesso: progetti, training, certificazioni (dalla scheda in Users o da Admin Panel → Users / Certs).
4. Se deve amministrare: flag Admin (dovrà attivare la 2FA).
5. A parte, se serve: pagina Team del sito pubblico ([9.3](#93-persone-del-team)) e condivisione del calendario Google delle assenze.

**Tesista o ospite.** Lo registra il supervisore con Users → **Add student** e gli passa il codice.

**Molti account insieme.** `scripts/create-lab-accounts.mjs` crea in blocco gli account di accesso con password provvisorie, per persone **già presenti in anagrafica**:
```bash
read -s SUPABASE_SERVICE_ROLE_KEY && export SUPABASE_SERVICE_ROLE_KEY   # incollare la chiave, non compare a schermo
node scripts/create-lab-accounts.mjs elenco.csv --dry-run               # prova
node scripts/create-lab-accounts.mjs elenco.csv
unset SUPABASE_SERVICE_ROLE_KEY
```
`elenco.csv` ha le colonne `name,email`. Lo script scrive accanto un file `...-created-<data>.csv` con le password provvisorie **in chiaro**: mandarle a ciascuno in privato e cancellare subito il file. La chiave `service_role` (Supabase → Project Settings → API) scavalca ogni regola: si usa solo così, sul proprio computer, mai in un file, in git o in chat.

**Cambio di e-mail.** Due passi, perché le due e-mail devono restare identiche:
1. `node scripts/create-lab-accounts.mjs --rename vecchia@x.it=nuova@y.it` cambia l'e-mail dell'account di accesso (la password resta);
2. Admin Panel → Users → la persona → **Edit**: scrivere la stessa e-mail nuova nell'anagrafica.

Il secondo passo si fa dall'app, non dal SQL Editor: lì un `UPDATE lab_users` viene rifiutato (vedi il riquadro qui sotto).

> **`lab_users` dal SQL Editor.** Il trigger `trg_protect_lab_user_fields` lascia cambiare ruolo, stato, e-mail, affiliazione e collegamento all'account solo a una sessione da amministratore dell'app. Il SQL Editor non ha una sessione dell'app: un `UPDATE lab_users ...` risponde "Only lab admins can change management fields". Quasi tutto si fa da Admin Panel → Users. Per le rare correzioni che richiedono SQL (per esempio riallineare i collegamenti con `supabase-2026-11-diagnose-account-links.sql`) si mette in pausa il trigger per la durata del comando e lo si riattiva subito:
> ```sql
> ALTER TABLE lab_users DISABLE TRIGGER trg_protect_lab_user_fields;
> -- ... l'UPDATE ...
> ALTER TABLE lab_users ENABLE TRIGGER trg_protect_lab_user_fields;
> ```
> Le `INSERT` e le letture non sono toccate dal trigger.

**Uscita dal laboratorio.** Admin Panel → Users → **Archive as Alumni**. Poi controllare:
- strumenti di cui era responsabile (Admin Panel → Instruments);
- reagenti di cui era responsabile (Reagents, ricerca per nome);
- fiale a suo nome in azoto e −80;
- tesisti di cui era supervisore;
- pagina Team del sito pubblico;
- condivisione del calendario Google.

**Rientro di un alumno.** Admin Panel → Users → Alumni → **Reactivate**. L'archiviazione aveva eliminato il suo account: la persona rifà "Create account" con un **codice di registrazione nuovo**, che compare nella sua scheda (Users → la persona: "No login yet. Registration code ..."). La scheda legge il codice ogni volta che viene aperta: se subito dopo "Reactivate" non lo mostra ancora, chiuderla e riaprirla.

La regola nel database (script `supabase-2026-12-signup-code-on-reactivation.sql`): un membro attivo senza account ha sempre un codice; chi ha un account, o è alumni, non ne ha. Un codice già emesso non viene mai sostituito. Per vedere chi è in attesa di registrarsi, con il codice da comunicare:
```sql
SELECT u.name, u.email, c.code, c.created_at
FROM   lab_signup_codes c JOIN lab_users u ON u.id = c.user_id
ORDER  BY u.name;
```
Prima di quello script (dicembre 2026) chi rientrava restava senza codice e non poteva registrarsi.

**Password dimenticata.**
1. Prima strada: **Forgot password?** nella pagina di login. Dire di guardare anche nella posta indesiderata.
2. Se l'e-mail non arriva, chi ha accesso a Supabase imposta una password provvisoria dal SQL Editor, e la persona la cambia subito da Change password. È la tecnica abituale per Supabase; su questo progetto non è ancora stata usata: provarla prima sul proprio account.
```sql
UPDATE auth.users
SET    encrypted_password = extensions.crypt('Provvisoria-Da-Cambiare-1', extensions.gen_salt('bf'))
WHERE  lower(email) = lower('nome.cognome@polimi.it');
```

**Telefono perso (2FA).** In Supabase → Authentication → Users → la persona → rimuovere i fattori MFA (se la voce non c'è, dal SQL Editor: `DELETE FROM auth.mfa_factors WHERE user_id = (SELECT id FROM auth.users WHERE lower(email) = lower('nome.cognome@polimi.it'));`). Al prossimo accesso la persona registra di nuovo l'app di autenticazione.

**Chi non riesce a entrare ("Access denied").** Quasi sempre l'e-mail dell'account non coincide con quella in anagrafica. Controllare con `scripts/supabase-2026-11-diagnose-account-links.sql` (sola lettura).

### Laboratorio

| Compito | Dove |
|---|---|
| Nuovo strumento, regole di prenotazione, responsabile, certificazione | Admin Panel → Instruments |
| Nuova certificazione e a chi è concessa | Admin Panel → Certs; o dalla scheda della persona in Users |
| **Giorni di chiusura del Politecnico** dell'anno | Admin Panel → Hours. Da inserire quando l'Ateneo pubblica il calendario |
| Periodi riservati e soglie delle assenze | Admin Panel → Absences |
| Orari di apertura e durata degli intervalli | Admin Panel → Hours |
| Nuovo frigorifero, congelatore, box | Admin Panel → Storage (→ Boxes) |
| Responsabili di uno stock, "Students may withdraw", etichette QR | Reagents → scheda dell'articolo |
| Inventario: correzioni di quantità | Reagents → Edit (chi gestisce le prenotazioni) oppure Withdraw / Restock |
| Tipi cellulari e colori delle fiale | Admin Panel → Cryo |
| Caricare un manuale o una scheda di sicurezza | Admin Panel → Manuals |
| Nuovo progetto | Admin Panel → Projects |
| Esportare il database | Admin Panel → Backup |

### Documenti per gli utenti
- **Guida utente** (`MiMic-Lab-Manager-user-guide.pdf`, due pagine in inglese) e **documento dei permessi**: generati dagli script Python in `assets-originals/import-2026-09/tools/` (`build_user_guide.py`, `build_permissions_doc.py`). Vanno rigenerati quando cambiano funzioni o permessi, e la guida va ricaricata in Manuals.

---

## 22. Automazioni

Tutto ciò che gira da solo, e come si controlla.

| Automazione | Dove gira | Quando | Cosa fa |
|---|---|---|---|
| Keep-alive Supabase | GitHub Actions, `ringo977/mimic` | Ogni giorno, 08:00 UTC | Una lettura dal database, perché il progetto non vada in pausa |
| Mirror GitHub Pages | GitHub Actions, `ringo977/mimic` | A ogni push su `main` | Ricostruisce e pubblica il mirror |
| Mirror GitLab Pages | Runner sul Mac di Marco | A ogni sync, se il Mac è acceso | Ricostruisce e pubblica il mirror |
| Backup settimanale cifrato | GitHub Actions, `ringo977/mimic-backups` | Ogni lunedì notte | Copia esterna del database ([sezione 23](#23-backup-storico-e-ripristino)) |
| `mimic-daily-snapshot` | Database (`pg_cron`) | Ogni notte, 02:30 UTC | Copia di tutte le tabelle dentro il database; elimina snapshot oltre 30 giorni e storico oltre 400 |
| `mimic-digest` | Database (`pg_cron`) | Ogni ora; spedisce alle 7, 13 e 19 ora italiana | Recap e-mail |
| `mimic-gcal-sync` | Database (`pg_cron`) + Edge Function | Ogni minuto | Assenze approvate su Google Calendar |
| `mimic-gcal-sync-cleanup` | Database (`pg_cron`) | Ogni notte, 03:20 UTC | Pulisce il registro delle esecuzioni del lavoro precedente |
| `purge-old-page-views` | Database (`pg_cron`) | Ogni notte, 04:10 UTC | Cancella le statistiche di visita oltre 13 mesi |

**Controllare i lavori del database** (Supabase → SQL Editor):
```sql
-- I cinque lavori devono esserci, tutti attivi
SELECT jobname, schedule, active FROM cron.job ORDER BY jobname;

-- Ultime esecuzioni ed eventuali errori
SELECT j.jobname, d.status, d.start_time, left(d.return_message, 100) AS message
FROM   cron.job_run_details d JOIN cron.job j USING (jobid)
ORDER  BY d.start_time DESC LIMIT 30;
```

### 22.1 Keep-alive
- Workflow `.github/workflows/keep-supabase-alive.yml`: legge una riga dalla tabella `reagents` con la chiave pubblica, fino a cinque tentativi, e fallisce se non riceve 200.
- Usa i secret `SUPABASE_URL` e `SUPABASE_ANON_KEY`. Se sono sbagliati il lavoro fallisce (in rosso nella scheda Actions) e dopo una settimana il progetto va in pausa: è successo a giugno 2026.
- GitHub spegne i lavori pianificati dopo 60 giorni senza attività nel repository.
- Da dicembre 2026 il database lavora comunque ogni minuto (sincronizzazione del calendario); il keep-alive resta come seconda sicurezza e come controllo esterno.
- **Progetto in pausa:** Supabase → progetto → Restore. Qualche minuto di attesa, poi ricaricare il Lab Manager. Dopo una pausa lunga controllare che i lavori `pg_cron` siano attivi.

### 22.2 Recap e-mail

Tre e-mail al giorno, **solo se c'è qualcosa da dire**. Tutto avviene nel database (`scripts/supabase-2026-11-email-digest.sql`): il lavoro orario compone un messaggio per destinatario e lo consegna a **Brevo**, che lo spedisce.

**Chi riceve cosa**
- Chi gestisce le prenotazioni (flag Admin, Admin, PI, Lab Manager, Project Manager): tutto. PI e Admin anche le assenze in attesa; i PI anche gli acquisti da approvare.
- I responsabili di uno strumento: la parte che riguarda i loro strumenti.
- I responsabili di un reagente: movimenti e scorta bassa dei loro articoli, in una sola e-mail alle 7, dal lunedì al venerdì.

**Contenuto:** alle 7 l'agenda del giorno e ciò che è successo dalle 19; alle 13 il pomeriggio e ciò che è successo dalle 7; alle 19 l'agenda di domani e ciò che è successo dalle 13. Prenotazioni fuori orario da autorizzare, assenze e acquisti in attesa, movimenti di magazzino, scorte basse, nuovi membri.

**Per gli utenti:** menu → **E-mail recap** → interruttore "Receive the recap". Chi ha il flag Admin ha anche tre pulsanti per farsi mandare subito il recap delle 7, 13 o 19 (utile come prova).

**Impostazioni** (tabella `app_settings`, chiave `digest`):

| Campo | Significato | Valore attuale |
|---|---|---|
| `enabled` | Acceso o spento | `true` |
| `hours` | Ore di invio, ora italiana | `[7, 13, 19]` |
| `reagent_hour` | Ora dell'unica e-mail per i responsabili di soli reagenti | `7` |
| `from_name`, `from_email` | Mittente. L'indirizzo deve essere un mittente verificato su Brevo | `MiMic Lab Manager`, `mimiclab.polimi@gmail.com` |
| `reply_to` | A chi arrivano le risposte | L'indirizzo di Marco Rasponi: **da cambiare al passaggio di consegne** |
| `only_to` | Se non è vuoto, spedisce solo a questi indirizzi (per le prove) | `[]` |
| `app_url` | Link al Lab Manager nelle e-mail | `https://www.mimic.polimi.it/lab/` |

```sql
SELECT value FROM app_settings WHERE key = 'digest';                                        -- leggere
UPDATE app_settings SET value = jsonb_set(value, '{enabled}', 'false') WHERE key = 'digest'; -- spegnere ('true' per riaccendere)
UPDATE app_settings SET value = jsonb_set(value, '{reply_to}', '"nome.cognome@polimi.it"') WHERE key = 'digest';
SELECT * FROM digest_log ORDER BY sent_at DESC LIMIT 30;                                     -- cosa è partito, a chi, con quale esito
```

**Perché Brevo e una casella Gmail.** Non abbiamo accesso al DNS del Politecnico e `polimi.it` chiede ai destinatari di diffidare dei messaggi `@polimi.it` spediti da servizi esterni: finirebbero nello spam. Brevo verifica il mittente con un codice via e-mail, senza toccare il DNS. Piano gratuito: 300 e-mail al giorno.

**Chiave di Brevo.** Sta nel Vault di Supabase con il nome `brevo_api_key`, e solo lì. Per sostituirla: creare una chiave nuova in Brevo, aggiornarla in Supabase (Vault), cancellare la vecchia in Brevo.

**Se le e-mail non arrivano:** guardare `digest_log` (colonna `note`), la posta indesiderata dei destinatari (Outlook, le prime volte), lo stato dell'account Brevo (mittente verificato, limite giornaliero), l'esecuzione di `mimic-digest`.

### 22.3 Assenze su Google Calendar

A senso unico: **dal Lab Manager a Google**. Sul calendario "MiMic – Absences & Smart Working" compaiono le assenze approvate (anche in automatico), entro un paio di minuti da ogni modifica.

**Cosa compare**
- Solo assenze approvate, da 60 giorni fa in avanti. Mai richieste in attesa, rifiutate o cancellate.
- Titolo: `Nome — Smart working` (con "morning" o "afternoon"), `Vacation`, `Trip / conference`, oppure **`Absent`**. Giorni liberi, permessi a ore e malattia sono tutti "Absent": la malattia è un dato sanitario e non deve essere riconoscibile fuori dal Lab Manager. Nessuna nota, nessun motivo.
- Eventi di giornata intera; permessi a ore e mezze giornate di smart working con l'orario.
- Gli eventi non occupano l'agenda di chi è iscritto al calendario (sono segnati come "disponibile").

**Regole d'uso**
- Chi vede il calendario si decide dalla **condivisione del calendario su Google**.
- Gli eventi si cambiano **solo dal Lab Manager**. Non modificare a mano su Google gli eventi creati dalla sincronizzazione; gli eventi aggiunti a mano dalle persone non vengono toccati.

**Come funziona**
1. Ogni minuto il database confronta l'elenco degli eventi che dovrebbero esserci con l'ultimo sincronizzato. Se è cambiato (o comunque ogni 6 ore) chiama la Edge Function `gcal-sync`.
2. La funzione chiede al database il lavoro da fare, ottiene un accesso a Google con il **service account**, legge solo gli eventi creati da lei, e aggiunge, aggiorna o cancella quanto serve, un evento alla volta.
3. Riferisce l'esito al database. In caso di errore riprova dopo 2, 4, 8, 16, 32, 60 minuti.

La funzione è raggiungibile senza autenticazione, ma chi la chiama non decide nulla: senza una richiesta in corso nel database risponde "niente da fare".

**Comandi** (SQL Editor):
```sql
SELECT * FROM gcal_sync_status();               -- stato, ultima sincronizzazione, eventi attesi, ultimo esito
SELECT gcal_sync_now();                         -- sincronizza adesso (azzera anche l'attesa dopo un errore)
UPDATE gcal_sync_state SET enabled = false;     -- spegnere (true per riaccendere)
UPDATE gcal_sync_state SET days_back = 60;      -- quanti giorni di passato tenere allineati
```
Lo stato normale è `ok — in sync`.

**Pezzi e dove stanno**

| Pezzo | Dove |
|---|---|
| Logica nel database | `scripts/supabase-2026-12-gcal-absences.sql` |
| Edge Function | `supabase/functions/gcal-sync/index.ts`; in Supabase → Edge Functions → `gcal-sync`, con "Verify JWT" **spento** |
| Secret della funzione | Supabase → Edge Functions → Secrets: `GOOGLE_SERVICE_ACCOUNT_JSON` (il file della chiave del service account, intero) e `GCAL_CALENDAR_ID` (l'ID del calendario: Google Calendar → impostazioni del calendario → "Integra calendario") |
| Service account | Google Cloud, progetto `mimic-lab`: `mimic-absences@mimic-lab-488315.iam.gserviceaccount.com`, con l'API Google Calendar abilitata |
| Condivisione | Il calendario è condiviso con il service account con il permesso "Apportare modifiche agli eventi" |

**Aggiornare la funzione.** Dopo aver modificato `index.ts`: Supabase → Edge Functions → `gcal-sync` → Code, incollare il file intero, Deploy. (Con la CLI: `supabase functions deploy gcal-sync --project-ref vfruyyrpriymhmelgidr --no-verify-jwt`; sul Mac di Marco la CLI non parte, per questo si usa la dashboard.) Per copiare il file negli appunti: `pbcopy < supabase/functions/gcal-sync/index.ts`.

**Sostituire la chiave del service account.** Google Cloud → IAM → Service accounts → Keys → nuova chiave JSON; incollarla nel secret `GOOGLE_SERVICE_ACCOUNT_JSON`; cancellare la chiave vecchia; cancellare il file scaricato. Il file della chiave non va mai messo nella cartella del sito né mandato in chat o per e-mail.

**Messaggi di errore tipici** (colonna `state` di `gcal_sync_status()`)

| Messaggio | Causa e rimedio |
|---|---|
| "Google refused access to the calendar" | Il calendario non è più condiviso con il service account, o l'ID è sbagliato |
| "Google is limiting the writes" / "Rate Limit Exceeded" | Troppe scritture ravvicinate: riprende da sola al minuto dopo |
| "database call gcal_sync_begin failed (HTTP 404)" | Capita subito dopo aver rieseguito lo script: si risolve al tentativo successivo |
| "database call ... failed (HTTP 401)" o "(HTTP 403)" a ogni tentativo | Le chiavi del progetto sono cambiate e la funzione non riesce più a parlare con il database: controllare i secret della funzione |
| Errore sul token Google | Chiave del service account cancellata o API Calendar disabilitata |

**Rifare tutto da zero** (nuovo calendario o nuovo progetto): creare il service account e la chiave; abilitare l'API Google Calendar; condividere il calendario con l'indirizzo del service account; creare la funzione `gcal-sync` in Supabase con Verify JWT spento; inserire i due secret; eseguire lo script SQL; controllare con `gcal_sync_status()`.

---

## 23. Backup, storico e ripristino

Supabase, sul piano Free, **non conserva backup**. La protezione dei dati del Lab Manager è fatta da noi, a livelli.

| Livello | Cosa protegge | Dove sta | Durata | Automatico |
|---|---|---|---|---|
| 1. Storico per riga | Errori e cancellazioni su singole righe o tabelle | Nel database (`row_history`) | 400 giorni | sì |
| 2. Snapshot notturno | Lo stato di tutte le tabelle a una certa notte | Nel database (`db_snapshots`) | 30 giorni | sì, 02:30 UTC |
| 3. Backup settimanale cifrato | La perdita del progetto Supabase | GitHub, repository privato `ringo977/mimic-backups` | 90 giorni; il primo di ogni mese per sempre | sì, il lunedì notte |
| Export manuale | Una copia in mano prima di operazioni rischiose | Il proprio computer | — | no |
| ZIP dei PDF | I file dei manuali | Il proprio computer | — | **no** |

I livelli 1 e 2 stanno nello stesso database che proteggono: servono contro gli errori, non contro la perdita del progetto.

### Cosa NON è in nessun backup
- **I PDF dei manuali**: solo l'export ZIP manuale. Da fare ogni mese o dopo ogni caricamento importante.
- Gli account di accesso (password, 2FA): dopo un ripristino su un progetto nuovo ognuno ricrea il proprio account con un codice di registrazione.
- Statistiche delle visite, registro dei recap, stato della sincronizzazione del calendario, storico e snapshot.
- Impostazioni della dashboard, secret, Vault, Edge Function: si rifanno a mano seguendo la [sezione 27](#27-disaster-recovery).

### 23.1 Annullare un errore (Admin Panel → Backup → History & Recovery)

| Scheda | A cosa serve |
|---|---|
| **Recently deleted** | Righe cancellate negli ultimi 30 giorni: Restore le rimette. Per un manuale torna anche il PDF |
| **Change history** | Ogni modifica con chi e quando; si espande per vedere vecchio → nuovo; Revert riporta la riga a quella versione |
| **Point in time** | Riportare un'intera tabella a un certo istante, con anteprima di cosa cambierebbe. Non disponibile per gli utenti (si ripristinano uno alla volta) |
| **Daily snapshots** | Elenco degli snapshot; "Snapshot now"; "Download as backup" scarica uno snapshot nel formato del backup |

Anche i ripristini sono registrati e si possono annullare. Tutti gli utenti vedono la History del singolo reagente o della singola fiala; ripristina solo un amministratore.

### 23.2 Export e ripristino del database (Admin Panel → Backup)

- **Export Database (JSON):** scarica `mimic-backup-<data>.json` con 16 tabelle: strumenti, manutenzioni, stanze, progetti, certificazioni, unità e box, reagenti, prenotazioni, fiale, acquisti, registro attività, manuali (solo i dati, non i PDF), assenze, impostazioni, utenti.
- **Restore Database (JSON):** controlla il file, mostra quante righe per tabella e quali tabelle verrebbero svuotate, e chiede conferma. Poi esegue tutto in **un'unica operazione**: o riesce per intero o non cambia nulla. Le righe del file vengono scritte; quelle non presenti nel file vengono tolte; **utenti e impostazioni non vengono mai cancellati**; l'account di chi ripristina non viene toccato. Alla fine ricaricare la pagina.
- **Export PDFs (ZIP)** e **Restore PDFs**: tutti i PDF dei manuali presenti, in cartelle per categoria, con un file `manifest.json` che lega ogni PDF al suo manuale. La cartella `trash/` (PDF dei manuali cancellati) non entra nello ZIP. Se anche un solo PDF non si scarica, l'export si ferma con l'elenco dei file mancanti invece di produrre un backup incompleto.

Buona abitudine: prima di un import massiccio o di uno script SQL, **Snapshot now** ed **Export Database**.

### 23.3 Backup settimanale esterno

- Lo esegue il workflow del repository privato `ringo977/mimic-backups`, sui server di GitHub: nessun computer del laboratorio è coinvolto.
- Si collega al database con un utente di **sola lettura** (`backup_reader`), che può soltanto chiamare la funzione di export. La stringa di connessione è nel secret `SUPABASE_DB_URL` di quel repository.
- Produce il database nello stesso formato dell'export manuale (quindi ripristinabile dall'Admin Panel), più una copia in formato SQL quando possibile.
- **Cifra tutto con `age`**: i file si aprono solo con la chiave privata, che non è su GitHub.
- Conserva i file per 90 giorni tra gli artifact del workflow; il primo backup di ogni mese viene salvato per sempre nella cartella `archive/`.
- Le istruzioni per decifrare e ripristinare sono nel README di quel repository. In breve: scaricare il file, `age -d -i chiave-privata.txt -o backup.json file.json.age`, poi Restore Database.

**Da controllare ogni mese:** che l'ultima esecuzione del workflow sia verde e che il file prodotto non sia vuoto.

**Cambiare la password di `backup_reader`:** nel SQL Editor `ALTER ROLE backup_reader PASSWORD 'nuova-password-lunga';` e subito dopo aggiornare il secret `SUPABASE_DB_URL` nel repository dei backup. La stringa ha la forma `postgresql://backup_reader.<ref-progetto>:<password>@<host del Session pooler>:5432/postgres` (l'host si legge in Supabase → Connect → Session pooler).

### 23.4 Prove di ripristino
Una volta l'anno conviene provare un ripristino completo. **Mai sul progetto di produzione**: si crea un secondo progetto Supabase di prova, si segue la [sezione 27](#27-disaster-recovery), e alla fine lo si cancella.

---

## 24. Supabase: progetto e impostazioni

| | |
|---|---|
| Organizzazione | MiMicLab |
| Progetto | `mimic-lab` |
| Riferimento (ref) | `vfruyyrpriymhmelgidr` |
| Indirizzo | `https://vfruyyrpriymhmelgidr.supabase.co` |
| Regione | AWS eu-west-1 (Irlanda) |
| Piano | **Free** |

**Limiti del piano Free da tenere presenti** (controllare i valori aggiornati sul sito di Supabase): pausa dopo circa una settimana di inattività; nessun backup; spazio limitato per database e file; un progetto in pausa da molto tempo non è più riattivabile dalla dashboard. Dimensione attuale del database:
```sql
SELECT pg_size_pretty(pg_database_size(current_database()));
```

### Dove si trova cosa nella dashboard

| Sezione | A cosa serve qui |
|---|---|
| **SQL Editor** | Eseguire gli script di `scripts/`, i comandi di controllo di questo manuale |
| **Authentication → Users** | Elenco degli account di accesso; rimozione dei fattori 2FA |
| **Authentication → impostazioni** | Iscrizioni, conferma e-mail, password, URL di ritorno ([sezione 17](#17-accesso-e-account)) |
| **Storage** | Contenitore privato `manuals` (i PDF) e cartella `trash/` con i PDF dei manuali cancellati, da svuotare a mano ogni tanto |
| **Edge Functions** | Funzione `gcal-sync`, i suoi secret e i suoi log |
| **Database → Extensions** | `pg_cron`, `pg_net`, `btree_gist` devono essere attive |
| **Integrations → Cron** | Vista dei lavori pianificati |
| **Vault** (in Project Settings o in Integrations, secondo la versione della dashboard) | Secret `brevo_api_key` |
| **Project Settings → API / API Keys** | Indirizzo del progetto e chiavi |
| **Logs** | Errori di database, autenticazione, funzioni |
| **Organization → Team** | Chi ha accesso al progetto |

### Chiavi
- **Chiave pubblica (anon):** è nel codice del sito, ed è normale: da sola non legge nulla, perché ogni tabella è protetta da regole. Compare come valore predefinito in `lib/supabase.ts` e in `components/SiteAnalytics.tsx`, e nei secret di GitHub.
- **Chiave `service_role` (e le nuove chiavi "secret"):** scavalca tutte le regole. Non va in nessun file del repository. La usa solo `create-lab-accounts.mjs`, dal terminale, e la Edge Function, che la riceve da Supabase.
- **Se le chiavi vengono rigenerate:** aggiornare i due file sopra e i secret di GitHub, ricompilare e ripubblicare; controllare che la sincronizzazione del calendario funzioni ancora.

### Bucket dei PDF
Contenitore `manuals`, **privato**. Quattro regole di accesso: `manuals_bucket_select` (lettura per i membri), `manuals_bucket_insert`, `manuals_bucket_update`, `manuals_bucket_delete`. **Non rimuovere `manuals_bucket_select`** e non applicare i modelli di regole proposti dalla dashboard: se compare una regola del tipo "... all to public", va tolta con `scripts/supabase-2026-09-storage-cleanup.sql`.

### Regole di condotta
- Non creare tabelle o regole a mano dalla dashboard: ogni modifica passa da uno script in `scripts/`, così resta traccia e si può rifare.
- Dopo qualunque intervento manuale, eseguire `scripts/supabase-inspect.sql` (sola lettura) e confrontare.
- Ogni tabella dello schema `public` deve avere la Row Level Security attiva.

---

## 25. Database: tabelle, funzioni, trigger

### Tabelle (schema `public`, 23)

| Tabella | Contenuto |
|---|---|
| `lab_users` | Anagrafica: ruolo, affiliazione, flag Admin, stato, training, certificazioni, collegamento all'account, preferiti, rinuncia al recap |
| `lab_signup_codes` | Codici di registrazione di chi non ha ancora creato l'account |
| `locations` | Stanze |
| `instruments` | Strumenti: certificazione, regole di prenotazione, responsabile, manutenzione |
| `maintenance_logs` | Interventi di manutenzione |
| `certifications` | Definizione delle certificazioni |
| `projects` | Progetti |
| `bookings` | Prenotazioni (una riga per giorno; stato; identificativo di serie) |
| `storage_units`, `storage_boxes` | Frigoriferi, congelatori, dewar e i loro box |
| `reagents` | Magazzino: quantità, tipo, responsabili, dati degli anticorpi |
| `cryo_vials` | Fiale con posizione e numero di cellule |
| `wishlist_items` | Richieste d'acquisto |
| `absences` | Assenze e smart working |
| `manuals` | Dati dei documenti (i PDF sono nello storage) |
| `log_entries` | Registro delle attività (solo aggiunte) |
| `app_settings` | Impostazioni: chiavi `booking_settings`, `closures`, `absence_settings`, `cell_types`, `digest` |
| `row_history` | Versioni precedenti di ogni riga, 400 giorni |
| `db_snapshots` | Copia notturna delle tabelle, 30 giorni |
| `history_meta` | Da quando parte lo storico |
| `page_views` | Statistiche delle visite al sito pubblico, 13 mesi |
| `digest_log` | Registro dei recap spediti |
| `gcal_sync_state` | Stato della sincronizzazione con Google Calendar (una riga) |

Più il ruolo di database `backup_reader` (sola lettura, per il backup settimanale).

### Funzioni che decidono i permessi

| Funzione | Significato |
|---|---|
| `is_lab_member()` | Chi chiama è un membro attivo |
| `lab_effective_role()` | Ruolo effettivo secondo l'affiliazione |
| `lab_can(permesso)` | La matrice dei permessi |
| `is_aal2()` | La sessione ha superato la 2FA |
| `is_lab_admin()` | 2FA e (flag Admin oppure Admin, PI, Lab Manager, Project Manager) |
| `is_booking_manager()` | Gestisce le prenotazioni di tutti |
| `is_instrument_responsible()`, `can_approve_booking()` | Responsabile di uno strumento; può autorizzare una prenotazione |
| `is_lab_approver()`, `is_lab_order_handler()` | Approva gli acquisti; segna ordinato e consegnato |
| `lab_is_pi_or_admin()` | 2FA e (flag Admin oppure Admin, PI): i poteri pieni sulle schede degli utenti |
| `lab_can_request_absences()` | Può chiedere assenze |
| `lab_is_granter()`, `lab_can_grant_training()`, `lab_can_grant_certification()` | Chi concede training e certificazioni |
| `lab_can_add_students()`, `lab_can_add_members()` | Chi aggiunge persone |
| `can_access_stock()` | Accesso agli stock riservati |
| `lab_closure_on(data)` | Il giorno è di chiusura |

### Trigger principali

| Trigger | Tabella | Cosa impedisce o fa |
|---|---|---|
| `trg_protect_lab_user_fields` | `lab_users` | Nessuno si cambia ruolo, flag, certificazioni fuori dalle regole |
| `trg_lab_signup_guard` | `auth.users` | Registrazioni senza e-mail in anagrafica e codice |
| `trg_lab_issue_signup_code`, `trg_link_lab_user_auth` | `lab_users` | Codice di registrazione (esiste finché la persona è attiva e senza account); collegamento all'account |
| `trg_lab_drop_auth_on_alumni`, `trg_lab_drop_auth_on_delete` | `lab_users` | Elimina l'account di chi viene archiviato o cancellato |
| `bookings_enforce_policy` | `bookings` | Tutte le regole di prenotazione, posti, certificazione, stato "in attesa" |
| `bookings_enforce_closures` | `bookings` | Giorni di chiusura |
| `trg_protect_absence_status_*` | `absences` | Niente auto-approvazione; ricalcolo della regola |
| `trg_protect_wishlist_status_*` | `wishlist_items` | Passaggi di stato consentiti |
| `trg_protect_reagent_fields` | `reagents` | Quantità solo tramite le funzioni di prelievo; campi riservati |
| `trg_protect_instrument_fields`, `trg_protect_manual_fields` | `instruments`, `manuals` | Campi riservati |
| `trg_row_history` | 15 tabelle | Registra ogni modifica nello storico |
| `trg_page_views_force_ts` | `page_views` | Data e ora messe dal server |

Vincoli notevoli: una sola fiala per posizione (`cryo_vials_slot_box_excl`, `cryo_vials_slot_legacy_excl`); quantità di magazzino mai negativa; ruoli e affiliazioni limitati agli elenchi previsti. Aggiungere un ruolo o un'affiliazione richiede quindi anche uno script SQL.

### Funzioni chiamate dall'app
`claim_lab_user`, `lab_signup_precheck`, `adjust_reagent_stock`, `set_reagent_open_to_students`, `prepare_working_solution`, `book_series`, `restore_backup`, `history_restore_version`, `history_since`, `history_table_as_of`, `history_restore_table_as_of`, `take_db_snapshot_as_admin`, `site_stats`, `set_my_digest_opt_out`, `digest_send_me`.

---

## 26. Script SQL

Tutta la struttura del database è descritta da 56 script in `scripts/`. Non c'è un sistema di migrazioni automatico: ogni script è stato **incollato ed eseguito a mano** nel SQL Editor di Supabase, nell'ordine in cui è stato scritto.

### Regole

1. **Sul database di produzione non si riesegue uno script vecchio.** Molti script ridefiniscono funzioni e regole che script successivi hanno poi cambiato: rieseguirne uno riporta indietro le regole senza alcun errore. Se proprio serve, dopo vanno rieseguiti nell'ordine tutti quelli che lo seguono.
2. **`supabase-schema-reference.sql` non si esegue mai in produzione**: serve solo a ricostruire un progetto nuovo. **`supabase-rls-policies.sql` non si esegue mai, in nessun caso** (è superato e riaprirebbe le tabelle).
3. **Uno script nuovo per ogni modifica**, con nome `supabase-AAAA-MM-argomento.sql`, e in testa: a cosa serve, dopo quale script va eseguito, se è rieseguibile. In fondo, una `SELECT` di controllo che mostri l'esito atteso.
4. Scriverlo **rieseguibile** (`CREATE OR REPLACE`, `IF NOT EXISTS`, `DROP ... IF EXISTS`).
5. **Provarlo prima** su un Postgres usa-e-getta in Docker. Immagine con le stesse estensioni di Supabase: `public.ecr.aws/supabase/postgres` (versione 17). Se lo script tocca gli account, serve anche il contenitore `public.ecr.aws/supabase/gotrue` puntato su quel database: crea le tabelle e le funzioni vere dello schema `auth` (senza, manca per esempio `auth.jwt()`) e permette di provare una registrazione reale. I file di prova stanno fuori dal progetto e si cancellano alla fine, come i contenitori.
6. Prima di eseguirlo in produzione: **Snapshot now** ed **Export Database** dall'Admin Panel.
7. Dopo: aggiungere lo script all'elenco ordinato in testa a `supabase-schema-reference.sql`, **prima** della voce finale `supabase-2026-09-data-api-grants.sql`, e a questo manuale.
8. Una **tabella nuova** richiede: Row Level Security attiva, regole di accesso, permessi espliciti (i progetti recenti non ne concedono in automatico), e, se deve entrare nei backup, l'aggiunta all'elenco in `lib/backup.ts` e alle funzioni `backup_export` e `restore_backup`.
9. Una regola cambiata nel database va cambiata anche nell'app ([sezione 16](#16-lab-manager-panoramica)).

### Elenco, nell'ordine di esecuzione

**Base (giugno–luglio 2026)**

| Script | Contenuto |
|---|---|
| `supabase-schema-reference.sql` | Le tabelle di partenza. Solo per un progetto nuovo |
| `supabase-booking-settings.sql` | Tabella `app_settings`; prenotazioni a mezz'ora |
| `supabase-rls-policies.sql` | **Superato. Non eseguire** |
| `supabase-security-hardening.sql` | Accesso ai soli membri, protezione dei campi utente, regole del bucket |
| `supabase-reagent-stock-rpc.sql` | Prima versione del prelievo atomico (superata, resta per l'ordine) |
| `supabase-user-profile-fields.sql` | Campi del profilo, stato alumni |
| `supabase-absences.sql` | Tabella delle assenze |
| `supabase-site-analytics.sql`, `supabase-page-views-retention.sql` | Statistiche delle visite; conservazione a 13 mesi |

**Settembre 2026 (import iniziale e messa in sicurezza)**

| Script | Contenuto |
|---|---|
| `…09-roles.sql` | Elenco dei ruoli ammessi |
| `…09-cryo-storage.sql`, `…09-storage-boxes.sql` | Rack del dewar; tabella dei box |
| `…09-instrument-icons.sql` | Categorie e icone degli strumenti (solo dati) |
| `…09-booking-policy.sql` | Regole di prenotazione per strumento, prima versione |
| `…09-fields.sql`, `…09-shelf.sql`, `…09-door.sql`, `…09-cryo-cells.sql` | Codice vano, responsabile, lotto, ripiano, anta, numero di cellule |
| `…09-tighten.sql` | Identità legata all'account, 2FA per gli amministratori, vincoli |
| `…09-fix-assessment.sql` | Matrice dei permessi nel database, gestori delle prenotazioni |
| `…09-reagent-kind.sql` | Stock, working solution, responsabili |
| `…09-review-stefania.sql` | Correzioni dall'inventario (solo dati) |
| `…09-beta-round1.sql`, `…09-beta-round2.sql` | Correzioni dalle prove con i tester |
| `…09-booking-rules.sql` | Posti, gruppi, ore extra in attesa. **Rieseguirlo azzera le regole della cappa PDMS e del confocale** |
| `…09-history.sql` | Storico per riga, snapshot notturno |
| `…09-backup-reader.sql` | Utente di sola lettura ed export per il backup settimanale |
| `…09-consolidation.sql` | Ripristino in un'unica operazione, una fiala per posizione |
| `…09-booking-series.sql` | Prenotazioni su più giorni |
| `…09-storage-cleanup.sql` | Solo se compare una regola estranea sul bucket |
| `…09-data-api-grants.sql` | Permessi di base per l'accesso ai dati. **Sempre ultimo** nella ricostruzione |

**Ottobre 2026**

| Script | Contenuto |
|---|---|
| `…10-beta-round4.sql`, `…10-beta-round4b.sql` | Serie con orari per giorno, strumenti preferiti, correzioni |
| `…10-census-stefania.sql` | Censimento fisico del 19/10 (solo dati) |
| `…10-self-signup.sql` | "Add student", codici di registrazione, creazione autonoma dell'account |
| `…10-sw-half-day.sql` | Smart working a mezza giornata |
| `…10-wishlist-roles.sql` | Approvazione solo PI; ordini anche al Lab Manager |
| `…10-lab-assistant.sql` | Affiliazione Biomech, esterni come MSc, certificazioni condivise delle cappe |
| `…10-biomimx.sql` | Affiliazione BiomimX, ruolo effettivo |
| `…10-absences-mimic-only.sql` | Richieste di assenza solo per MiMic Lab |
| `…10-students-withdraw.sql` | "Students may withdraw" |
| `…10-log-instrument-names.sql` | Correzione una tantum del registro (solo dati; non fa parte della ricostruzione) |

**Novembre–dicembre 2026**

| Script | Contenuto |
|---|---|
| `…11-granters-staff-only.sql`, `…11-cert-responsibles-own-instruments.sql`, `…11-granter-responsibles.sql` | Chi concede training e certificazioni |
| `…11-affiliations-thlab-attic.sql` | Affiliazioni Th-Lab e ATTiC |
| `…11-closure-days.sql` | Giorni di chiusura del Politecnico |
| `…11-email-digest.sql` | Recap e-mail |
| `…11-secondary-antibodies.sql`, `…11-antibodies-primaries.sql` | Dati degli anticorpi |
| `…11-wishlist-motivation.sql`, `…11-wishlist-deferred.sql` | Progetto, motivazione, "Ask for more info" |
| `…11-diagnose-account-links.sql` | Diagnostica di sola lettura dei collegamenti account–anagrafica |
| `…12-gcal-absences.sql` | Assenze su Google Calendar |
| `…12-signup-code-on-reactivation.sql` | Codice di registrazione per ogni membro attivo senza account (anche chi rientra da alumni) |

**Strumenti**

| Script | Contenuto |
|---|---|
| `supabase-inspect.sql` | Sola lettura: elenca colonne, vincoli, indici, regole, funzioni, trigger, righe per tabella, bucket. Si esegue, si scarica il CSV e si confronta con il repository |

L'ordine esatto, con le dipendenze, è nell'intestazione di `scripts/supabase-schema-reference.sql`.

---

## 27. Disaster recovery

Procedura per ricostruire tutto su un progetto Supabase nuovo, se quello attuale è perso. Tempo stimato: mezza giornata. Servono: questo repository, l'ultimo backup (dal repository `mimic-backups`, con la chiave `age`, o un export manuale recente), l'ultimo ZIP dei PDF.

1. **Nuovo progetto** Supabase (regione europea). Attivare le estensioni `pg_cron` e `pg_net`.
2. **Eseguire gli script** nel SQL Editor, uno alla volta, nell'ordine dell'intestazione di `scripts/supabase-schema-reference.sql` (è lo stesso della [sezione 26](#26-script-sql)). Non eseguire `supabase-rls-policies.sql`, `…10-log-instrument-names.sql` e `…11-diagnose-account-links.sql`. Gli script di soli dati sono innocui su un database vuoto. `supabase-2026-09-data-api-grants.sql` per ultimo. L'intera sequenza, compreso lo script di dicembre, è stata eseguita in quest'ordine il 12/12/2026 su un database di prova (immagini Docker di Supabase: Postgres e GoTrue) senza errori; lì non c'era lo storage, quindi le regole del bucket non sono state provate.
3. **Bucket:** Storage → New bucket → `manuals`, con "Public bucket" spento, senza modelli di regole. Controllare con `supabase-inspect.sql` che ci siano solo le quattro regole `manuals_bucket_*`.
4. **Authentication:** iscrizioni accese, conferma e-mail spenta, password minima 8, TOTP attivo, URL di ritorno ([sezione 17](#17-accesso-e-account)).
5. **Collegare il sito al progetto nuovo:** aggiornare indirizzo e chiave pubblica in `lib/supabase.ts` e `components/SiteAnalytics.tsx` e nei secret di GitHub; build e deploy. Per una prima prova senza pubblicare: gli stessi due valori in `.env.local` e `npm run dev`.
6. **Primo amministratore:** dal SQL Editor inserire la propria riga in `lab_users` con il modello che sta in fondo a `supabase-schema-reference.sql`, usando lo stesso `id` che si ha nel backup. La riga riceve un codice di registrazione; leggerlo con
   ```sql
   SELECT c.code FROM lab_signup_codes c JOIN lab_users u ON u.id = c.user_id
   WHERE  lower(u.email) = lower('nome.cognome@polimi.it');
   ```
   poi aprire `/lab`, **Create account** con quella e-mail e quel codice, entrare e attivare la 2FA. Non creare l'account dalla dashboard (Authentication → Add user): il database rifiuta ogni account nuovo che non presenti il codice di registrazione, e la dashboard non lo presenta (dedotto dal trigger `trg_lab_signup_guard`; non provato).
7. **Ripristinare i dati:** Admin Panel → Backup → Restore Database (JSON), poi Restore PDFs (ZIP).
8. **Controllo delle regole:** rieseguire il blocco di verifica in fondo a `supabase-schema-reference.sql`: deve stampare "RLS enabled on every table in public."
9. **Account delle persone:** ognuno rifà "Create account" con il proprio codice di registrazione, che gli amministratori leggono nelle schede di Users. Chi amministra riattiva la 2FA.
10. **Recap e-mail:** inserire la chiave di Brevo nel Vault (`SELECT vault.create_secret('<chiave>', 'brevo_api_key');`) e controllare la chiave `digest` in `app_settings`.
11. **Google Calendar:** creare la funzione `gcal-sync`, inserire i due secret, aggiornare `gcal_sync_state.function_url` con l'indirizzo del progetto nuovo ([sezione 22.3](#223-assenze-su-google-calendar)).
12. **Backup settimanale:** lo script `backup-reader` stampa una password nuova: aggiornare il secret `SUPABASE_DB_URL` nel repository dei backup.
13. **Verifiche finali:** i cinque lavori `pg_cron` attivi; una prenotazione di prova; un prelievo di prova; `gcal_sync_status()`; un recap di prova dal menu; il keep-alive verde su GitHub.

L'intestazione di `supabase-schema-reference.sql` elenca gli stessi passi dal punto di vista del database, ed è stata riallineata a questa procedura il 12/12/2026 (fino ad allora chiudeva dicendo di spegnere le iscrizioni e accendere la conferma e-mail: il contrario di ciò che serve).

Se a essere perso è **il sito pubblico** (server Polimi): basta un nuovo deploy. Se è perso **il computer di chi pubblica**: [sezione 3](#3-preparare-un-computer-da-zero) più i file di credenziali. Se è perso **GitHub**: il sorgente è anche su GitLab e sul computer di chi pubblica.

---

## 28. Credenziali e file segreti

### 28.1 File sul computer di chi pubblica

Stanno nella radice del progetto e sono tutti in `.gitignore`.

| File | Contenuto | Serve a |
|---|---|---|
| `deploy.polimi.env` | `FTP_HOST`, `FTP_PORT`, `FTP_USER`, `FTP_PASS`, `FTP_REMOTE_DIR` | Deploy in produzione |
| `deploy.gitlab.env` | `GITLAB_TOKEN`, `GITLAB_REPO`, `GITLAB_SUBFOLDER` | Sync su GitLab |
| `deploy.polimi.cert.pem` | Copia del certificato del server FTPS (non è un segreto) | Verifica del server durante il deploy |
| `.env.local` (facoltativo) | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Solo per puntare a un altro progetto Supabase |
| `ASSESSMENT_*.md` | Valutazioni di sicurezza interne | Consultazione. **Mai su GitHub** |
| `mimic passwd.txt`, `*.rtf` | Vecchi appunti con credenziali | Nulla: vanno spostati in un password manager e tolti dalla cartella |

Modello dei file (i valori veri non vanno mai scritti altrove):
```
# deploy.polimi.env
FTP_HOST=131.175.186.58
FTP_PORT=2121
FTP_USER=mimic
FTP_PASS='<password>'          # apici singoli se contiene ! o spazi
FTP_REMOTE_DIR=htdocs-SSL

# deploy.gitlab.env
GITLAB_TOKEN=<token personale>  # permessi: read_repository, write_repository
GITLAB_REPO=https://gitlab.polimi.it/DEIB/mimic.git
GITLAB_SUBFOLDER=mimic-website
```

### 28.2 Segreti custoditi dai servizi

| Segreto | Dove sta | Chi lo usa |
|---|---|---|
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | GitHub → `ringo977/mimic` → Settings → Secrets and variables → Actions | Keep-alive e build del mirror |
| `SUPABASE_DB_URL` (utente `backup_reader`) | GitHub → `ringo977/mimic-backups` → Secrets | Backup settimanale |
| Chiave privata `age` | Password manager di chi custodisce i backup | Aprire i backup |
| Chiave `service_role` di Supabase | Solo nella dashboard di Supabase | `create-lab-accounts.mjs`, incollata al momento |
| `brevo_api_key` | Vault di Supabase | Recap e-mail |
| `GOOGLE_SERVICE_ACCOUNT_JSON`, `GCAL_CALENDAR_ID` | Supabase → Edge Functions → Secrets | Sincronizzazione del calendario |
| `FTP_PASS` come variabile CI | GitLab → Settings → CI/CD → Variables (solo se si usasse il job `deploy_ftp`) | Non usato |
| Credenziali di Brevo, della casella Gmail del lab, di Google Cloud | Password manager | Accesso ai rispettivi pannelli |

### 28.3 Regole

- Nessuna password, chiave o token in git, in questo manuale, in chat o per e-mail. Il repository GitHub è **pubblico** e la sua storia è per sempre.
- Prima di ogni commit: `git status`. Non devono comparire file `.env`, `.pem`, `.rtf`, `ASSESSMENT_*`, né nulla di `assets-originals/`.
- La chiave `service_role` si incolla solo nel terminale con `read -s` (non compare a schermo né nella cronologia) e si toglie subito con `unset`.
- Niente di `assets-originals/` va in `public/`.
- Le prove distruttive e di ripristino si fanno su un progetto Supabase separato, mai su quello di produzione.
- La chiave pubblica di Supabase (anon) nel codice è normale: la sicurezza è nelle regole del database.

### 28.4 Se un segreto è stato esposto, o quando cambia il gestore

| Segreto | Come si sostituisce |
|---|---|
| Password FTP | Chiederne una nuova a ICT (`hosting@polimi.it`); aggiornare `deploy.polimi.env` |
| Token GitLab | GitLab → Preferences → Access Tokens: revocare e crearne uno nuovo; aggiornare `deploy.gitlab.env` |
| Chiavi Supabase | Dashboard → API Keys; poi [sezione 24](#24-supabase-progetto-e-impostazioni), "Chiavi" |
| Password di `backup_reader` | `ALTER ROLE backup_reader PASSWORD '...'`; aggiornare `SUPABASE_DB_URL` |
| Chiave Brevo | Nuova chiave in Brevo; aggiornare il Vault; cancellare la vecchia |
| Chiave del service account Google | Nuova chiave JSON; aggiornare il secret; cancellare la vecchia |
| Chiave `age` | Generare una nuova coppia, mettere la chiave pubblica nel workflow dei backup. I backup vecchi restano apribili solo con la chiave vecchia |
| Password degli utenti del Lab Manager | Ognuno da Change password |

Al cambio del gestore conviene sostituire tutto ciò che la persona uscente conosceva, e togliere i suoi accessi a Supabase, GitHub, GitLab, Google Cloud, Brevo.

---

## 29. Calendario delle manutenzioni

**A ogni pubblicazione**
- Le tre verifiche `curl` e uno sguardo alla pagina modificata ([sezione 15](#15-procedura-di-pubblicazione)).

**Ogni settimana** (due minuti)
- GitHub → Actions: "Keep Supabase Alive" e "Deploy to GitHub Pages" verdi.
- `SELECT * FROM gcal_sync_status();` → `ok — in sync`.

**Ogni mese**
- Repository dei backup: ultima esecuzione verde, file non vuoto.
- Admin Panel → Backup → **Export PDFs (ZIP)**, da conservare fuori dal computer.
- Lavori del database attivi e senza errori ([sezione 22](#22-automazioni)); `digest_log` senza note d'errore.
- Dimensione del database e dei file su Supabase rispetto ai limiti del piano.
- Admin Panel → Instruments: manutenzioni in scadenza.

**Ogni tre–sei mesi**
- Scadenza del token GitLab.
- Aggiornamenti di sicurezza delle dipendenze: `npm outdated`, `npm audit`; aggiornare Next.js all'ultima versione 14.x, poi `npx tsc --noEmit`, `npm run build:polimi`, prova in locale del sito e del Lab Manager, deploy. Un salto di versione maggiore (Next 15, React 19) è un lavoro a parte.
- Users: persone che hanno lasciato il laboratorio da archiviare; chi ha il flag Admin.
- Contenuti scritti nel codice: posizioni aperte, riquadri della homepage ([sezione 10](#10-contenuti-scritti-nel-codice)).
- Storage di Supabase: svuotare `trash/` dei PDF cancellati da tempo.

**Ogni anno**
- **Gennaio:** build e deploy, per aggiornare l'anno nel footer.
- Giorni di chiusura del Politecnico del nuovo anno (Admin Panel → Hours); periodi riservati delle assenze.
- Pagina Team e grant: chi è arrivato, chi è partito, progetti conclusi da spostare tra i passati.
- Testi di privacy e cookie: ancora veri? Aggiornare "Last updated".
- Prova di ripristino su un progetto separato ([sezione 23.4](#234-prove-di-ripristino)).
- Certificato del server FTPS: se il deploy segnala un errore di certificato, riscaricarlo.
- Guida utente e documento dei permessi: ancora allineati all'app?
- Questo manuale: rileggere le sezioni 2, 28 e 31 e aggiornare la data in testa.

---

## 30. Troubleshooting

### Build e sito pubblico

| Sintomo | Causa probabile | Rimedio |
|---|---|---|
| Il build fallisce con un errore su un file `.json` | Virgola di troppo o mancante, virgolette non chiuse | Validare il file ([sezione 8](#8-i-file-di-dati)) |
| Il build fallisce con errori di tipo | Un campo obbligatorio mancante in un JSON, o un errore nel codice | Leggere il file e la riga indicati; `npx tsc --noEmit` |
| Sito online senza stili né immagini | Caricato un build fatto con `npm run build` | `npm run deploy:polimi` |
| `/lab/` risponde 403 | Build vecchio, o manca `trailingSlash: true` | Controllare che esista `out/lab/index.html`; ricostruire |
| Un'immagine non compare | Percorso o maiuscole diversi dal nome del file (il server distingue maiuscole e minuscole, il Mac no) | Correggere il percorso nel JSON |
| Una news non compare in homepage | Non è tra le prime tre del file | Spostarla in cima |
| Una pubblicazione non compare nella scheda di una persona | Autore scritto in modo diverso da `"Cognome, I."` | Uniformare |
| Online si vede la versione vecchia | Cache del browser | Finestra anonima o Cmd+Shift+R |
| Il mirror GitHub non si aggiorna | Il push toccava solo `.md` o `scripts/`; oppure il workflow è fallito | GitHub → Actions; avviarlo a mano |

### Deploy

| Sintomo | Causa probabile | Rimedio |
|---|---|---|
| "Missing deploy.polimi.env" | File di credenziali assente | [Sezione 3](#3-preparare-un-computer-da-zero) |
| Non si connette all'FTP | Non si è sulla rete Polimi | Attivare GlobalProtect. Verifica: `route -n get 131.175.186.58` deve passare da un'interfaccia `utun` |
| "530 Login incorrect" | Password cambiata o scaduta, account bloccato, oppure password non tra apici singoli | Non insistere con i tentativi (rischio di blocco). Controllare `deploy.polimi.env`; se il file non è cambiato dall'ultimo deploy riuscito, scrivere a ICT (`hosting@polimi.it`). Il sito in linea non viene toccato: lo script si ferma prima di cancellare |
| Errore di certificato | Il server ha un certificato nuovo | Riscaricare `deploy.polimi.cert.pem` |
| "Swap deploy failed" seguito da "Falling back" | Normale su questo server | Nessuno |
| Trasferimento lentissimo o "426 Failure reading network stream" | `ftp:ssl-protect-data` attivo | Usare lo script, non lftp a mano |
| Upload interrotto a metà | Rete caduta | Rilanciare `SKIP_BUILD=1 npm run sync:polimi`: ricarica tutto |
| Sync GitLab: errore di autenticazione | Token scaduto | Nuovo token in `deploy.gitlab.env` |
| Sync GitLab: errori sulla copia di lavoro | `.gitlab-clone/` rovinata | `rm -rf .gitlab-clone` e rilanciare (la riscarica) |
| GitLab: "Artifacts too large" | `out/` oltre 100 MB | Alleggerire le immagini ([sezione 11](#11-immagini-e-video)) |
| Pipeline GitLab ferma su "pending" | Il Mac con il runner è spento | Attendere, o registrare un runner proprio |

### Lab Manager

| Sintomo | Causa probabile | Rimedio |
|---|---|---|
| "Connecting to database..." senza fine, o login che non risponde | Progetto Supabase in pausa | Supabase → Restore ([sezione 22.1](#221-keep-alive)) |
| "Access denied for ..." | Persona non in anagrafica, archiviata, o e-mail diversa tra account e anagrafica | Controllare in Users; `supabase-2026-11-diagnose-account-links.sql` |
| "Create account" rifiutato | E-mail non registrata o codice sbagliato; account già esistente | Rileggere il codice nella scheda; se l'account esiste, Forgot password |
| Banner rosso "NOT saved to the server" | Rete assente, oppure operazione non permessa a quel ruolo, oppure amministratore entrato senza 2FA | Ricaricare e riprovare; controllare i permessi; uscire e rientrare con la 2FA |
| Banner "Could not load data from the server" | Rete o database non raggiungibili | Non modificare nulla; ricaricare |
| "Booking refused by the server: ..." | Una regola dello strumento (posti, limite settimanale, certificazione, chiusura) | Il messaggio dice quale |
| Non vedo le modifiche di un collega | I dati si caricano all'ingresso | Ricaricare la pagina |
| Una certificazione concessa sparisce dopo il ricaricamento | Chi l'ha concessa non ne aveva il permesso | [Sezione 18](#18-ruoli-affiliazioni-e-permessi) |
| Il browser resta su un account sbagliato | Sessione vecchia | `/lab/?switch_account=1` |
| Import CSV: "0 imported" o colonne non riconosciute | File separato da punto e virgola | Salvare con le virgole |
| Restore Database: messaggio che rimanda a uno script | Funzione di ripristino assente (progetto nuovo) | Completare l'ordine degli script |
| Site Stats: "Stats backend not set up yet" | Script delle statistiche non eseguito (progetto nuovo) | `supabase-site-analytics.sql` e `supabase-page-views-retention.sql` |
| Il QR di un reagente apre un indirizzo sbagliato | Etichetta generata da un'anteprima locale o da un mirror | Rigenerarla dalla produzione |

### Automazioni

| Sintomo | Rimedio |
|---|---|
| Keep-alive rosso | Controllare i due secret; se il progetto è in pausa, riattivarlo |
| Recap non arrivano | [Sezione 22.2](#222-recap-e-mail), "Se le e-mail non arrivano" |
| Calendario Google non aggiornato | `SELECT * FROM gcal_sync_status();` e la tabella degli errori in [22.3](#223-assenze-su-google-calendar) |
| Nessuno snapshot recente in History & Recovery | Lavoro `mimic-daily-snapshot` non attivo: controllare `cron.job` ed estensione `pg_cron` |
| Backup settimanale rosso | Password di `backup_reader` cambiata o progetto in pausa: controllare `SUPABASE_DB_URL` |

---

## 31. Limiti noti e punti aperti

Stato al 12/12/2026. Non sono urgenze: sono le cose che chi gestisce il sito deve sapere per non restarne sorpreso.

### Sito pubblico
1. **Immagini mancanti nei topic di ricerca.** In `research.json` tredici sezioni indicano un file che non esiste in `public/images/research/`: `cardiac-genetic.jpg`, `joints-shear.jpg`, `brain-3d.jpg`, `brain-circuits.jpg`, `lung-copd.jpg`, `liver-dili.jpg`, `vasculature-myocardium.jpg`, `vasculature-bbb.jpg`, `tumour-gbm.jpg`, `tumour-melanoma.jpg`, `multi-liver-heart.jpg`, `multi-liver-tumour.jpg`, `tech-sensors.jpg`. Due hanno un video al loro posto; le altre undici sezioni escono senza figura. Manca inoltre un quattordicesimo file, `liver.jpg`, che non è la figura di una sezione ma l'immagine della card del topic Liver: nella pagina Research quella card mostra un riquadro grigio (verificato il 13/12/2026; per ora resta così, vedi `docs/STATO_E_ATTIVITA.md`).
2. **Pubblicazioni correlate imprecise.** Il confronto è per pezzi di parola: "liver" trova anche "delivery" (quattro articoli nel topic Liver). Il topic Respiratory non ne trova nessuna.
3. **Didascalia delle gallerie con una sola foto:** non viene mostrata.
4. **Pagina 404 e intestazione `Permissions-Policy`:** `.htaccess` è ignorato, quindi un indirizzo inesistente mostra la pagina 404 standard di Apache, non quella del sito. Si può chiedere a ICT. Il reindirizzamento verso `www` e le altre intestazioni di sicurezza sono invece già attivi sul server ([sezione 14](#14-i-tre-canali-di-pubblicazione)).
5. **Testo della Cookie Policy:** rimanda a un link "Cookie settings" nel footer, che in realtà si chiama "Privacy Settings".
6. **Due link nella pagina Network** (verso Grants e Contact) non funzionano sul mirror GitHub. In produzione sì.
7. **Grant passati:** se si aggiunge un abstract a un progetto passato con lo stesso `id` di uno corrente, i due riquadri si aprono insieme. Gli importi non sono mostrati.
8. **Date delle news:** un visitatore in un fuso a ovest dell'Europa può vedere il giorno precedente.
9. **File residui, non usati:** `data/collaborations.json`, `components/ContactForm.tsx`, il pacchetto `react-leaflet`, `public/images/partners/imperial.png`, `.gh-pages-config.json`, `old-grants.csv`, la cartella `updates/` (con un PDF di 11 MB che viaggia su GitHub e GitLab ma non nel sito).
10. **Nessun test automatico.** Gli errori si trovano al build e guardando l'anteprima.
11. **Deploy manuale**, legato alla VPN e a un computer configurato; durante l'upload il sito può dare errori per uno–tre minuti.
12. **Mirror GitLab** aggiornato solo quando il Mac con il runner è acceso.

### Lab Manager
1. **I PDF non sono in nessun backup automatico.** L'export manuale (Export PDFs) non comprende la cartella `trash/` dei PDF cancellati.
2. **Nessun aggiornamento in tempo reale** tra utenti.
3. **Le fiale non si spostano né si modificano.**
4. **Activity Log:** mancano i filtri per manuali e assenze; l'export contiene solo le 500 righe caricate.
5. **Import CSV** solo con virgole, senza controllo dei doppioni per i reagenti, non annullabile in blocco.
6. **Assenze:** le festività non sono considerate nel conteggio dei giorni; alcuni testi citano "2 giorni" anche se la soglia viene cambiata; chi approva non ha un pulsante per cancellare l'assenza di un altro.
7. **Strumenti:** non esiste uno stato "fuori servizio".
8. **Wishlist → Stock to Inventory:** scadenza e soglia provvisorie da correggere a mano.
9. **Testi rimasti indietro:** i messaggi di archiviazione e cancellazione invitano ancora a disattivare l'account in Supabase; due suggerimenti sui training nel modulo utente descrivono regole precedenti.
10. **`lab_users` non si modifica dal SQL Editor** senza mettere in pausa un trigger ([sezione 21](#21-compiti-ricorrenti-dellamministratore), "Cambio di e-mail").
11. **E-mail di recupero password:** dipende dal servizio di posta di Supabase, non verificato di recente.
12. **Nessun avviso automatico** se si fermano la sincronizzazione del calendario, i recap o gli snapshot: si scopre solo controllando ([sezione 29](#29-calendario-delle-manutenzioni)).
13. **Piano Free di Supabase:** pausa per inattività, nessun backup del fornitore, limiti di spazio.
14. **`docs/policy-assenze.html`** è una bozza di luglio 2026, in parte superata.
15. **La CLI `supabase`** non funziona sul Mac usato finora: la Edge Function si pubblica dalla dashboard.

Corretti il 12/12/2026, da provare una volta sul sito vero perché le prove sono state fatte su copie locali:
- **Home → Documents Available:** i PDF ora si aprono come dalla pagina Manuals (prima il link non portava a nulla).
- **Export PDFs (ZIP):** non si interrompe più quando nel contenitore c'è la cartella `trash/` (cioè dopo la prima cancellazione di un manuale).
- **Rientro di un alumno:** riceve un codice di registrazione nuovo, **dopo** che lo script `supabase-2026-12-signup-code-on-reactivation.sql` è stato eseguito in produzione.

I punti aperti che riguardano la sicurezza non sono elencati qui: sono nei file `ASSESSMENT_*.md`, che restano in locale.

### In sospeso al 12/12/2026
- **Deploy in produzione delle correzioni del 12/12/2026** (Home → Documents Available, Export PDFs): quel giorno il server FTP ha rifiutato l'accesso ("530 Login incorrect") perché la password FTP era scaduta (aggiornamento del 13/12/2026). Il sito in linea è rimasto quello del 2/12; GitHub, GitLab e il mirror GitHub Pages sono aggiornati. È attesa una nuova password: quando arriva, aggiornare `deploy.polimi.env`, poi `npm run deploy:polimi`. Fino ad allora non tentare l'accesso. Controllo: `curl -sI https://www.mimic.polimi.it/lab/index.html | grep -i last-modified` deve dare la data del deploy.
- `scripts/supabase-2026-12-signup-code-on-reactivation.sql`: non è stato possibile verificare se sia stato eseguito in produzione. Se il controllo dice di no, eseguirlo (prima: Snapshot now ed Export Database). Controllo: `SELECT tgattr::text = '' FROM pg_trigger WHERE tgname = 'trg_lab_issue_signup_code';` deve restituire `true`.
- Pubblicazione 108 (Advanced Biology): confermare come scrivere il quarto autore. Sul sito è "Torres Garcia, R."; l'editore lo indicizza come "Garcia, R.T.".
- Confermare che `scripts/supabase-2026-11-closure-days.sql` sia stato eseguito. Controllo: `SELECT tgname FROM pg_trigger WHERE tgname = 'bookings_enforce_closures';` deve restituire una riga.
- Condividere il calendario Google delle assenze con i membri, in sola lettura.
- Cancellare (o custodire) il file della chiave del service account scaricato durante la configurazione.
- Al passaggio di consegne: cambiare `reply_to` dei recap ([sezione 22.2](#222-recap-e-mail)).

---

## 32. Possibili miglioramenti

**Sito pubblico**
- Controllo automatico a ogni push: validazione dei JSON, immagini citate che esistono, build.
- Togliere i file residui (punto 9 della sezione precedente) e la dipendenza inutilizzata.
- Completare o togliere le immagini mancanti dei topic: le tredici di sezione e quella della card del topic Liver.
- Parole chiave dei topic confrontate per parola intera.
- Uno script unico di pubblicazione che faccia build, controllo della dimensione, commit, i tre canali e le verifiche finali.
- Conversione automatica delle immagini (WebP) al momento dell'aggiunta.
- Monitoraggio esterno di `www.mimic.polimi.it` con avviso via e-mail.

**Pubblicazione**
- Chiedere a ICT la pagina 404 del sito (`ErrorDocument 404 /404.html`), l'intestazione `Permissions-Policy` e, se possibile, un deploy che non richieda la VPN.
- Un runner GitLab che non dipenda da un computer personale, oppure rinunciare al mirror GitLab Pages.

**Lab Manager**
- Indicatore nell'Admin Panel sullo stato di snapshot, recap e sincronizzazione del calendario, o una riga nel recap quando qualcosa è fermo.
- PDF dei manuali nel backup automatico.
- Spostamento e modifica delle fiale.
- Stato "fuori servizio" per gli strumenti.
- Festività nel calcolo delle assenze.
- Import CSV che accetti il punto e virgola e segnali i doppioni.
- Aggiornamento in tempo reale delle prenotazioni.
- Passaggio a un piano Supabase a pagamento: niente pausa, backup del fornitore.
- Un server di posta proprio in Supabase per le e-mail di recupero password.

---

## 33. Altri documenti del repository

| Documento | Cos'è | Quanto fidarsi |
|---|---|---|
| `README.md` | Presentazione breve del progetto e rimandi | Aggiornato nelle linee generali |
| `SITE_UPDATE_GUIDE.md` | Guida rapida in inglese a contenuti e pubblicazione | Riallineata al codice il 12/12/2026. Utile per gli esempi campo per campo. Non copre l'amministrazione del Lab Manager |
| `DEPLOY_FTPS.md` | Scheda tecnica del deploy FTPS: parametri del server, perché delle impostazioni | Riallineata al codice il 12/12/2026 |
| `PROJECT_SUMMARY.md`, `SETUP_INSTRUCTIONS.md` | Fotografia del progetto a gennaio 2026 | **Storici.** Non seguirli (parlano di Vercel, Netlify, pagine che non esistono più) |
| `.cursor/rules/site-operations.mdc` | Regole sintetiche per l'assistente AI dell'editor | Riallineate il 12/12/2026. Vanno aggiornate quando cambia la procedura di pubblicazione, altrimenti l'assistente lavora con regole vecchie |
| Intestazioni degli script in `scripts/` | Il perché e il come di ogni modifica al database | Affidabili per il singolo script, alla data in cui è stato scritto. L'intestazione di `supabase-schema-reference.sql` (ordine di ricostruzione) è stata riallineata il 12/12/2026 |
| `docs/policy-assenze.html` | Policy assenze stampabile | Bozza di luglio 2026 |
| `updates/`, `old-grants.csv` | Materiale della prima impostazione del sito | Storico |
| `assets-originals/import-2026-09/README.md` (solo in locale) | Diario di lavoro da settembre 2026 | La fonte più dettagliata sul perché delle scelte del Lab Manager |
| README del repository `mimic-backups` | Come decifrare e ripristinare un backup | Riferimento per il backup settimanale |

---

## 34. Glossario

- **Export statico:** il sito è un insieme di file già pronti; nessun programma gira sul server.
- **Build:** l'operazione che trasforma sorgente e dati nei file di `out/`.
- **basePath:** prefisso dell'indirizzo sotto cui il sito è servito (`/mimic` su GitHub Pages, vuoto in produzione).
- **Mirror:** copia del sito a un altro indirizzo, non indicizzata.
- **FTPS:** FTP protetto da TLS. Qui l'accesso è cifrato e il trasferimento dei file no, per velocità.
- **VPN GlobalProtect:** collegamento alla rete del Politecnico da fuori sede.
- **Supabase:** servizio cloud che fornisce database PostgreSQL, autenticazione, archivio di file e funzioni.
- **RLS (Row Level Security):** regole del database che decidono, riga per riga, chi può leggere o scrivere.
- **Trigger:** controllo che il database esegue da solo a ogni scrittura su una tabella.
- **RPC:** funzione del database chiamata dall'app.
- **Edge Function:** piccolo programma ospitato da Supabase, fuori dal database.
- **`pg_cron`, `pg_net`:** estensioni del database per i lavori pianificati e per le chiamate verso l'esterno.
- **Vault:** cassaforte di Supabase per i segreti usati dal database.
- **Chiave anon / `service_role`:** la prima è pubblica e soggetta alle regole; la seconda le scavalca tutte.
- **Service account:** utente tecnico di Google usato dalla sincronizzazione del calendario.
- **2FA / TOTP:** secondo fattore di accesso, un codice a tempo generato da un'app sul telefono.
- **Flag Admin:** spunta che dà accesso all'amministrazione, indipendente dal ruolo.
- **Ruolo effettivo:** il ruolo che conta per i permessi, dopo aver considerato l'affiliazione.
- **Keep-alive:** lettura quotidiana che impedisce a Supabase di mettere in pausa il progetto.
- **Snapshot:** copia di tutte le tabelle a un certo momento.
- **`age`:** programma di cifratura usato per i backup settimanali.
- **Disaster recovery:** ricostruzione completa dopo la perdita di un servizio.
- **Runner:** computer che esegue le pipeline di GitLab.

