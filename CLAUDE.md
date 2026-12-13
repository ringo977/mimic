# CLAUDE.md — sito del MiMic Lab

Istruzioni essenziali per lavorare su questo progetto. Il responsabile è Marco Rasponi (PI del laboratorio): rispondi in italiano, parti dal risultato, e scrivi i comandi esatti quando deve eseguire qualcosa lui.

Tutto ciò che è scritto qui è stato verificato sul codice il 13/12/2026, tranne i punti della sezione finale "Situazione aperta e punti da confermare".

## Il progetto

- Sito statico Next.js 14 (`output: 'export'`), TypeScript, Tailwind. Produzione: `https://www.mimic.polimi.it`.
- **Sito pubblico:** i contenuti sono in `data/*.json`, le immagini in `public/images/`.
- **Lab Manager** (`/lab`): applicazione interna che gira nel browser e usa Supabase. Regole in `data/lab-data.ts`, codice in `components/lab/` e `lib/`.
- Il repository GitHub è **pubblico**.

Documenti, in ordine di utilità:

| Per sapere | Leggi |
|---|---|
| Tutto, nel dettaglio (documento di riferimento) | `MANUALE_SITO.md` |
| Pagine, elementi condivisi, punti delicati | `docs/ARCHITETTURA.md` |
| Come si pubblica | `docs/DEPLOY.md` |
| Che cosa è aperto oggi | `docs/STATO_E_ATTIVITA.md` |
| Parametri del server FTPS | `DEPLOY_FTPS.md` |

`PROJECT_SUMMARY.md`, `SETUP_INSTRUCTIONS.md` e `updates/` sono storici (gennaio 2026): non usarli come fonte.

## Comandi

```bash
npm ci                    # dipendenze: cancella e ricrea node_modules
npm run dev               # http://localhost:3000
npx tsc --noEmit          # controllo dei tipi (nessun output = a posto)
npm run lint              # deve finire senza errori; restano avvisi noti
npm run build:polimi      # build di produzione in out/ (prefisso vuoto)
du -sh out/               # deve restare sotto 100 MB
node -e "JSON.parse(require('fs').readFileSync('data/FILE.json','utf8')); console.log('OK')"
```

Non ci sono test automatici. `npm run build` (senza `:polimi`) produce il build per GitHub Pages con prefisso `/mimic`: non va mai caricato in produzione.

## Come lavorare

**1. Struttura e aspetto del sito non si toccano, salvo richiesta esplicita.**
La maggior parte delle richieste riguarda i contenuti: si risolvono nei file `data/*.json` e in `public/images/`, senza modificare componenti. Non cambiare di tua iniziativa layout, menu, colori e caratteri (`tailwind.config.ts`, `app/globals.css`), animazioni, testi delle pagine o indirizzi. Se una richiesta sui contenuti sembra richiedere una modifica all'aspetto, dillo prima di farla. Niente riordini o "pulizie" del codice non richiesti, nemmeno dei file segnalati come inutilizzati.

**2. Prima di modificare un elemento condiviso, guarda chi lo usa.**
Cerca gli import del file e controlla ogni pagina coinvolta. I casi da ricordare:

- `app/layout.tsx`, `app/globals.css`, `tailwind.config.ts` valgono per **tutte** le pagine, Lab Manager compreso (gli stili di base di titoli e link agiscono anche dentro `/lab`).
- `Navbar` e `Footer` sono in ogni pagina; le voci del menu sono scritte in entrambi.
- `NewsCard`: Home e News. `ResearchCard`: Home e Research. `ui/Button` e `ui/Card`: Home, Grants, Contact e quattro card. `ui/useDialogA11y`: 14 componenti, pubblici e del Lab Manager.
- Anche i dati sono condivisi: `publications.json` alimenta Publications, le schede delle persone in Team, le pagine dei topic di ricerca e i contatori della Home; `team.json` alimenta Team, Publications e i contatori; `news.json` News e Home; `research.json` Research, le pagine dei topic, la Home e la sitemap.
- `data/lab-data.ts` è usato da quasi tutto il Lab Manager.

La tabella completa è in `docs/ARCHITETTURA.md`, sezioni 3–7.

**3. Controlla anche la visualizzazione su schermo stretto.**
Il sito ha una disposizione diversa sugli schermi stretti. Sotto i 1280 px il menu pubblico passa alla versione mobile; sotto i 1024 px il Lab Manager sostituisce la barra laterale con una barra in basso. Dopo una modifica visibile, guarda le pagine coinvolte con `npm run dev` sia a larghezza desktop sia a larghezza telefono (circa 390 px). Nei contenuti, i casi tipici sono titoli lunghi, nomi lunghi, immagini con proporzioni insolite, gallerie. Se non hai modo di vedere la pagina, non darla per verificata: scrivilo e chiedi a Marco di controllare.

**4. Alla fine di ogni lavoro, di' che cosa hai verificato.**
Elenca i controlli eseguiti e il loro esito (tipi, lint, validazione dei JSON, build, pagine guardate, a quale larghezza) e, separatamente, ciò che **non** hai verificato. Una prova fatta in locale o su una copia non è una prova sul sito vero: tienile distinte.

**5. Niente commit, push, sincronizzazioni o deploy senza una richiesta esplicita di Marco.**
Vale per ognuno di questi comandi: `git commit`, `git push`, `bash scripts/sync-gitlab.sh`, `npm run deploy:polimi`, `npm run sync:polimi`. Prepara la modifica, fai i controlli, mostra il risultato e aspetta. Una richiesta di modificare qualcosa non è una richiesta di fare il commit né di pubblicare; se la richiesta nomina solo alcuni passi (per esempio il solo commit), fai solo quelli. Anche il solo push rende pubblico il contenuto, perché il repository è pubblico. Il mirror GitHub Pages si ricostruisce da solo, ma il workflow attuale ignora i push che modificano solo file Markdown (e `scripts/`, `updates/`, `.rtf`).

Quando Marco chiede di pubblicare, segui `docs/DEPLOY.md` scegliendo i canali adatti al tipo di modifica:

- contenuti o codice del sito: GitHub, GitLab, FTPS e controllo finale;
- solo documentazione o script SQL: GitHub e GitLab, senza FTPS.

Se non è chiaro quali canali servono, chiedilo. Riferisci l'esito di ogni canale usato; se uno fallisce, fermati e dillo.

## Contenuti

- **Pubblicazioni e news:** voce nuova **in cima** all'elenco, `id` intero successivo al più alto.
- **Autori:** `"Cognome, Iniziali."`.
- **News:** data `"YYYY-MM-DD"`; tag ammessi `News`, `Publication`, `Award`, `Conference`, `Event`, `Outreach` (`Publication` per gli articoli in uscita, `News` per la stampa); `gallery` e `captions` della stessa lunghezza.
- **Team:** in ordine di anzianità; foto 800×800 px, sotto 200 KB, in `public/images/team/nome-cognome.jpg`.
- **Immagini delle news:** circa 1200 px di larghezza, sotto 300 KB (`sips -Z 1200 public/images/news/foto.jpg`).
- Dopo ogni modifica a un JSON, validalo con il comando qui sopra.
- Tutto ciò che è in `public/` viene pubblicato, anche se ignorato da git. Gli originali ad alta risoluzione vanno in `assets-originals/`, mai in `public/`.
- Immagini e indirizzi scritti a mano nei componenti devono usare `siteBasePath` (`lib/site-base-path.ts`), altrimenti si rompono sul mirror GitHub.

Formato completo di ogni file: `MANUALE_SITO.md`, sezioni 8 e 9.

## Lab Manager e database

- Non modificare il Lab Manager (`app/lab/`, `components/lab/`, `data/lab-data.ts`, `lib/supabase*`, `lib/backup.ts` e simili) se non è richiesto in modo specifico.
- **In locale `/lab` è collegato al database vero.** Non creare, modificare o cancellare dati da lì per fare prove.
- Le regole (ruoli, permessi) esistono due volte: nel browser e nel database. Una modifica va fatta in entrambi i posti.
- Il database si modifica solo con un nuovo file `scripts/supabase-YYYY-MM-argomento.sql`: rieseguibile, provato prima su un Postgres di prova, con una `SELECT` di controllo alla fine. Lo esegue Marco, incollandolo nel SQL Editor di Supabase: tu non esegui nulla sul database di produzione. Ogni script nuovo va aggiunto all'elenco in testa a `scripts/supabase-schema-reference.sql` e a `MANUALE_SITO.md`, sezione 26.
- Mai rieseguire uno script vecchio sul database vero; mai eseguirvi `supabase-schema-reference.sql` (serve solo a ricostruire un progetto da zero).

## Sicurezza

- Mai credenziali in un commit, in un file del repository o in chat. Stanno in file locali ignorati da git: `deploy.polimi.env`, `deploy.gitlab.env`, `deploy.polimi.cert.pem`, `mimic passwd.txt`, `*.rtf`. Non stamparne il contenuto.
- `ASSESSMENT_*.md` restano solo in locale: mai in un commit, e il loro contenuto non va riportato in file pubblici.
- `assets-originals/` contiene materiale non destinato alla pubblicazione: non aprire quei file senza una richiesta precisa.
- Prima di un commit, `git status` non deve mostrare nessuno di questi file. Aggiungi i file per nome, non con `git add .`.
- Verso GitLab si passa solo da `scripts/sync-gitlab.sh`, mai con `git push` diretto.
- Le impostazioni FTPS in `scripts/deploy-polimi-ftp.sh` non si cambiano. Se il server rifiuta l'accesso, non ritentare: fermati e avvisa.

## Situazione aperta e punti da confermare

Punti non verificabili dal codice, o in attesa di Marco o di terzi. Lo stato aggiornato è in `docs/STATO_E_ATTIVITA.md`.

- Lo stato del deploy FTPS (ultimo deploy riuscito, eventuali blocchi in corso) è in `docs/STATO_E_ATTIVITA.md` e in `docs/DEPLOY.md`: consultali prima di parlare di pubblicazione. Non tentare accessi al server né deploy senza una richiesta di Marco.
- Non è stato possibile verificare se `scripts/supabase-2026-12-signup-code-on-reactivation.sql` sia stato eseguito in produzione.
- Il repository non dice quali script SQL siano stati eseguiti sul database vero: chiedilo, non darlo per scontato.
- Indirizzo e stato del mirror GitLab Pages.
- Se nella cartella del progetto c'è un promemoria privato locale (`ASSESSMENT_PROMEMORIA_PRIVATO_*.md`, ignorato da git), consultalo per le attività interne ancora aperte. Non copiarne né riportarne il contenuto in documenti pubblici senza una richiesta di Marco.
- La regola per Cursor `.cursor/rules/site-operations.mdc` contiene istruzioni simili a queste: se la modifichi o modifichi questo file, tieni allineati i due, finché esistono entrambi.
