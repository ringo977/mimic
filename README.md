# MiMic Lab Website — Politecnico di Milano

Sito web del **MiMic Lab** (Microfluidics and Biomimetic Microsystems Laboratory), DEIB, Politecnico di Milano. Online su **[www.mimic.polimi.it](https://www.mimic.polimi.it)**.

Sito statico Next.js 14 (`output: 'export'`): i contenuti pubblici vivono in file JSON (`data/`), il build produce HTML/CSS/JS puri in `out/`. Include il **Lab Manager** (`/lab`), app interna di gestione laboratorio basata su Supabase.

## 📚 Documentazione

| Documento | Contenuto |
|---|---|
| [`MANUALE_SITO.md`](MANUALE_SITO.md) | **Manuale completo** (italiano), il documento di riferimento: sito pubblico, pubblicazione, Lab Manager, database e script SQL, automazioni, backup, disaster recovery, credenziali, manutenzione |
| [`SITE_UPDATE_GUIDE.md`](SITE_UPDATE_GUIDE.md) | Guida operativa rapida (inglese): come aggiornare contenuti e pubblicare |
| [`DEPLOY_FTPS.md`](DEPLOY_FTPS.md) | Scheda tecnica del deploy FTPS su www.mimic.polimi.it (parametri del server, perché delle impostazioni) |

## 🚀 Quick start

```bash
npm install
npm run dev          # sviluppo locale su http://localhost:3000
```

## 📝 Aggiornare i contenuti

Tutti i contenuti pubblici sono in `data/*.json`:

| File | Contenuto |
|---|---|
| `data/publications.json` | Pubblicazioni (le nuove in cima) |
| `data/news.json` | News ed eventi (le nuove in cima) |
| `data/team.json` | Team: PI, membri, alumni |
| `data/grants.json` | Grant correnti e passati |
| `data/network.json` | Collaborazioni, società, spin-off, mappa |
| `data/research.json` | Topic di ricerca (con pagine di dettaglio) |

Le immagini vanno in `public/images/` (team 800×800 <200 KB, news ~1200 px <300 KB). Le foto originali ad alta risoluzione vanno in `assets-originals/` (fuori da git e dal deploy), **mai** in `public/`.

Dopo ogni modifica, valida il JSON:

```bash
node -e "JSON.parse(require('fs').readFileSync('data/news.json','utf8')); console.log('OK')"
```

## 🌍 Pubblicazione (3 canali)

**Polimi FTPS è il canale di produzione primario.**

```bash
# 1. Sorgente su GitHub (il mirror GitHub Pages si ricostruisce da solo)
git add … && git commit -m "…" && git push origin main

# 2. Mirror su GitLab Polimi (invia l'ultimo commit)
bash scripts/sync-gitlab.sh "messaggio"

# 3. Produzione: www.mimic.polimi.it via FTPS (~1-3 min, richiede rete Polimi o VPN GlobalProtect)
npm run deploy:polimi
```

| Canale | URL | basePath | Note |
|---|---|---|---|
| **Polimi FTPS** | `www.mimic.polimi.it` | *(vuoto)* | **Produzione.** Credenziali in `deploy.polimi.env` (gitignored) |
| GitLab Pages | `mimic-XXXXXX.pages.gitlab.polimi.it` | *(vuoto)* | Mirror, build via CI (solo quando il runner è acceso). Sync **solo** con `scripts/sync-gitlab.sh` |
| GitHub Pages | `ringo977.github.io/mimic/` | `/mimic` | Mirror, ricostruito a ogni push su `main` (`origin`). Il repository è **pubblico**: niente segreti |

## 🛠️ Tech stack

Next.js 14 (App Router, static export) · TypeScript · Tailwind CSS · Framer Motion · Lucide React · Leaflet (mappa network) · Supabase (Lab Manager e statistiche delle visite: auth, PostgreSQL, storage, una Edge Function per il calendario delle assenze)

## 🔍 SEO e statistiche

- `sitemap.xml` e `robots.txt` generati al build (`app/sitemap.ts`, `app/robots.ts`)
- Proprietà verificata su Google Search Console (meta tag in `app/layout.tsx`)
- Statistiche visite first-party (Supabase `page_views`, con consenso cookie) — dashboard in Lab Manager → Site Stats

## 📄 License

© 2026 MiMic Lab, Politecnico di Milano. All rights reserved.
