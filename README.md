# MiMic Lab Website — Politecnico di Milano

Sito web del **MiMic Lab** (Microfluidics and Biomimetic Microsystems Laboratory), DEIB, Politecnico di Milano. In produzione su **[www.mimic.polimi.it](https://www.mimic.polimi.it)**.

## Cosa contiene

- **Sito pubblico.** Next.js 14 con export statico (`output: 'export'`): i contenuti stanno in `data/*.json`, le immagini in `public/images/`, e il build produce HTML, CSS e JavaScript nella cartella `out/`. Non c'è un server applicativo.
- **Lab Manager** (`/lab`). Applicazione interna del laboratorio (strumenti, reagenti, criobanca, ordini, manuali, assenze). Gira tutta nel browser e usa Supabase per autenticazione, database PostgreSQL e archivio dei PDF.
- **Script.** Pubblicazione (`scripts/deploy-polimi-ftp.sh`, `scripts/sync-gitlab.sh`), 56 script SQL del database (`scripts/supabase-*.sql`), una Edge Function per il calendario delle assenze (`supabase/functions/gcal-sync`).

Il repository GitHub è **pubblico**: niente credenziali, niente file `ASSESSMENT_*.md`, niente da `assets-originals/`.

## Documentazione

| Documento | Contenuto |
|---|---|
| [`MANUALE_SITO.md`](MANUALE_SITO.md) | **Manuale completo**, il documento di riferimento: sito pubblico, pubblicazione, Lab Manager, database e script SQL, automazioni, backup, disaster recovery, credenziali, manutenzione |
| [`docs/ARCHITETTURA.md`](docs/ARCHITETTURA.md) | Pagine, CSS e JavaScript condivisi, componenti, dipendenze, punti delicati |
| [`docs/DEPLOY.md`](docs/DEPLOY.md) | Come si pubblica il sito, con ciò che è verificato e ciò che non lo è |
| [`docs/STATO_E_ATTIVITA.md`](docs/STATO_E_ATTIVITA.md) | Stato attuale, attività aperte, problemi noti, decisioni recenti |
| [`CLAUDE.md`](CLAUDE.md) | Istruzioni essenziali per lavorare sul progetto con Claude Code |
| [`SITE_UPDATE_GUIDE.md`](SITE_UPDATE_GUIDE.md) | Guida operativa rapida (inglese): aggiornare i contenuti e pubblicare |
| [`DEPLOY_FTPS.md`](DEPLOY_FTPS.md) | Scheda tecnica del deploy FTPS (parametri del server, motivo delle impostazioni) |

`PROJECT_SUMMARY.md`, `SETUP_INSTRUCTIONS.md` e la cartella `updates/` sono documenti storici di gennaio 2026: non descrivono il sito attuale.

## Avvio in locale

Servono Node.js 20 o successivo (con npm) e git.

```bash
npm ci               # dipendenze: cancella e ricrea node_modules (.npmrc imposta già legacy-peer-deps)
npm run dev          # http://localhost:3000 — il Lab Manager è su /lab
```

Non serve nessun file `.env`. **Attenzione:** senza `.env.local` il Lab Manager in locale si collega al database vero del laboratorio (l'indirizzo del progetto Supabase e la chiave pubblica hanno un valore predefinito in `lib/supabase.ts`). Qualunque cosa si salvi da `/lab` in locale finisce in produzione.

## Verifica

Il progetto non ha test automatici. I controlli disponibili sono questi:

```bash
# 1. Tipi TypeScript: nessun output = nessun errore
npx tsc --noEmit

# 2. Lint: deve terminare senza errori (restano avvisi noti su <img> e dipendenze di hook)
npm run lint

# 3. JSON valido, per ogni file di dati modificato
node -e "JSON.parse(require('fs').readFileSync('data/news.json','utf8')); console.log('OK')"

# 4. Build di produzione e dimensione (deve restare sotto 100 MB)
npm run build:polimi && du -sh out/
```

Poi si guardano nel browser, con `npm run dev`, le pagine toccate dalla modifica.

Dopo una pubblicazione in produzione:

```bash
for p in / /news/ /lab/; do curl -s -o /dev/null -w "%{http_code}  $p\n" "https://www.mimic.polimi.it$p"; done
```

Il risultato atteso è `200` tre volte.

## Aggiornare i contenuti

| File | Contenuto |
|---|---|
| `data/publications.json` | Pubblicazioni (le nuove in cima) |
| `data/news.json` | News ed eventi (le nuove in cima) |
| `data/team.json` | Team: PI, membri, alumni |
| `data/grants.json` | Grant correnti e passati |
| `data/network.json` | Collaborazioni, società, spin-off, mappa |
| `data/research.json` | Topic di ricerca (ognuno ha una pagina di dettaglio) |

Le immagini vanno in `public/images/` (team 800×800 px sotto 200 KB, news circa 1200 px di larghezza sotto 300 KB). Le foto originali ad alta risoluzione vanno in `assets-originals/`, fuori da git e dal sito, **mai** in `public/`: tutto ciò che sta in `public/` viene pubblicato.

Formati, tag e regole di ogni file: [`MANUALE_SITO.md`](MANUALE_SITO.md), sezioni 8 e 9.

## Pubblicazione

Tre canali: **Polimi FTPS** (produzione, `www.mimic.polimi.it`), GitHub (sorgente e mirror su GitHub Pages), GitLab del Politecnico (mirror). La procedura è in [`docs/DEPLOY.md`](docs/DEPLOY.md).

## Tech stack

Next.js 14 (App Router, export statico) · TypeScript · Tailwind CSS · Framer Motion · Lucide React · Leaflet (mappa della pagina Network) · Supabase (Lab Manager e statistiche delle visite)

## License

© 2026 MiMic Lab, Politecnico di Milano. All rights reserved.
