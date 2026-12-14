# Pubblicazione del sito

Stato al 13/12/2026. Questo documento dice come si pubblica e, per ogni punto, se la cosa è stata verificata. I parametri del server FTPS e il motivo di ogni impostazione sono in [`DEPLOY_FTPS.md`](../DEPLOY_FTPS.md); la spiegazione completa è in [`MANUALE_SITO.md`](../MANUALE_SITO.md), sezioni 14 e 15.

**Come leggere le sigle**

- **[V]** verificato leggendo gli script e i file di configurazione del repository.
- **[P]** provato eseguendo un comando (è indicata la data).
- **[C]** da confermare: dipende da sistemi esterni al repository, o non è stato riverificato.

Nessuna credenziale è scritta qui. Stanno in file locali ignorati da git: `deploy.polimi.env`, `deploy.gitlab.env`, `deploy.polimi.cert.pem`.

---

## 1. I tre canali

| Canale | Indirizzo | Come si aggiorna | Prefisso (`basePath`) |
|---|---|---|---|
| **Polimi FTPS — produzione** | `https://www.mimic.polimi.it` | A mano, con `npm run deploy:polimi`, da un computer in rete Polimi o in VPN | vuoto |
| GitHub — sorgente e mirror | `github.com/ringo977/mimic` (pubblico), `ringo977.github.io/mimic/` | `git push origin main`. Il push rende pubblico il contenuto; il mirror si ricostruisce solo se il push tocca anche file diversi da `.md`, `.rtf`, `scripts/` e `updates/` | `/mimic` |
| GitLab Polimi — mirror | `gitlab.polimi.it/DEIB/mimic`, cartella `mimic-website/` | `bash scripts/sync-gitlab.sh "messaggio"` | vuoto |

Che cosa è verificato:

- I tre comandi esistono e fanno quanto descritto sotto. **[V]** `package.json`, `scripts/`
- La produzione risponde: `200` su `/`, `/news/`, `/lab/`; `mimic.polimi.it` rimanda con un 301 a `www.mimic.polimi.it`. **[P]** 13/12/2026
- Il mirror GitHub Pages risponde `200` e le ultime esecuzioni del workflow sono riuscite. **[P]** 13/12/2026
- L'ultimo push su GitHub e l'ultima sincronizzazione su GitLab sono riusciti. **[P]** 12/12/2026
- L'ultimo deploy FTPS riuscito è del 14/12/2026 **[P]**: `Last-Modified` di `/lab/index.html` = 14/12/2026 09:18 GMT. Il tentativo del 12/12/2026 era stato rifiutato dal server (`530 Login incorrect`) perché la password FTP era scaduta (indicato da Marco il 13/12/2026); con la nuova password, messa da Marco in `deploy.polimi.env` il 14/12, l'accesso è riuscito al primo tentativo. Vedi [`STATO_E_ATTIVITA.md`](STATO_E_ATTIVITA.md).
- L'indirizzo esatto del mirror GitLab Pages e il suo stato attuale. **[C]** I documenti lo indicano come `mimic-XXXXXX.pages.gitlab.polimi.it`; l'indirizzo che compare in `SITE_UPDATE_GUIDE.md` non ha risposto a una prova fatta il 13/12/2026 fuori dalla rete Polimi.

## 2. Procedura

Commit, push, sincronizzazione e deploy si fanno solo su richiesta esplicita di Marco.

Vale per una modifica a contenuti o codice del sito; per le modifiche che non toccano il sito vedi "Varianti". I comandi vanno eseguiti dalla cartella del progetto, in quest'ordine: la sincronizzazione su GitLab invia **l'ultimo commit**, quindi il commit viene prima.

```bash
# 0. Controlli (vedi README.md, "Verifica")
npx tsc --noEmit
npm run build:polimi && du -sh out/        # deve restare sotto 100 MB

# 1. Sorgente su GitHub: il push rende pubblico il contenuto del repository.
#    Il mirror GitHub Pages si ricostruisce da solo, ma non se il push tocca
#    solo file .md, .rtf, scripts/ o updates/.
git add data/FILE.json public/images/...    # elencare i file: mai "git add ." alla cieca
git commit -m "Descrizione"
git push origin main

# 2. Mirror su GitLab
bash scripts/sync-gitlab.sh "Descrizione"

# 3. Produzione (rete Polimi o VPN GlobalProtect)
npm run deploy:polimi

# 4. Controllo: atteso 200 tre volte
for p in / /news/ /lab/; do curl -s -o /dev/null -w "%{http_code}  $p\n" "https://www.mimic.polimi.it$p"; done
```

Tutti i comandi qui sopra sono stati eseguiti con successo in passato da questa cartella; l'ultima volta il 12/12/2026 i passi 0–2, il 14/12/2026 i passi 0, 3 (nella variante `SKIP_BUILD=1 npm run sync:polimi`) e 4. **[P]**

**Varianti**

- Se `out/` è appena stato prodotto da `npm run build:polimi`, il passo 3 può essere `SKIP_BUILD=1 npm run sync:polimi`, che carica `out/` senza rifare il build. **[V]** Mai dopo `npm run build`: quel build ha il prefisso `/mimic` e in produzione romperebbe stili e immagini.
- Modifiche solo a documentazione (`.md`) o a script SQL: bastano i passi 1 e 2. Il sito in produzione non cambia e il workflow di GitHub Pages non parte. **[V]** Attenzione: la regola di Cursor (`.cursor/rules/site-operations.mdc`) non è un file `.md`: se è nel push, il workflow parte e ricostruisce il mirror, con lo stesso contenuto.
- Per sapere quale build è in linea: `curl -sI https://www.mimic.polimi.it/lab/index.html | grep -i last-modified` restituisce data e ora dell'ultimo caricamento. **[P]** 13/12/2026

**Prima del commit.** `git status` non deve mostrare file di credenziali, `ASSESSMENT_*.md` né nulla di `assets-originals/`. Sono già in `.gitignore`. **[V]**

## 3. Che cosa fanno gli script

### `npm run deploy:polimi` → `scripts/deploy-polimi-ftp.sh` **[V]**

1. Legge `deploy.polimi.env` (si ferma se manca, o se manca `lftp`).
2. Esegue `npm run build:polimi`, salvo `SKIP_BUILD=1`.
3. Toglie da `out/` i file `.DS_Store` e `.gitkeep`.
4. Se esiste `deploy.polimi.cert.pem`, verifica con quello il certificato del server; se manca, prosegue senza verifica e lo segnala.
5. Primo tentativo: carica in una cartella provvisoria e la scambia con quella in linea. Su questo server fallisce sempre, perché la cartella superiore non è scrivibile: il messaggio "Swap deploy failed" è normale. **[P]** rivisto il 14/12/2026 (`550 Create directory operation failed`); già verificato il 26/09/2026 secondo il commento nello script
6. Ripiego, che è il percorso reale: **svuota** la cartella remota `htdocs-SSL/` e ricarica tutto `out/`.

Conseguenze da conoscere:

- Durante il caricamento il sito è incompleto o non risponde. La durata indicata nei documenti è 1–3 minuti. **[C]** non rimisurata
- Se il caricamento si interrompe a metà, il sito in linea resta incompleto finché non si rilancia lo stesso comando. **[V]** logica dello script
- Lo script non controlla il risultato: il passo 4 della procedura va fatto a mano. **[V]**
- A ogni esecuzione lo script accede due volte al server (tentativo e ripiego). Se l'accesso viene rifiutato, non insistere: fermarsi e avvisare. **[V]**
- Le impostazioni FTPS dello script (`ftp:ssl-protect-data false`, modalità passiva, nessun mirror incrementale) non vanno cambiate: i motivi sono in `DEPLOY_FTPS.md`. **[V]** presenti nello script · **[C]** i motivi, misurati nel 2026 e non riprovati

### `bash scripts/sync-gitlab.sh "messaggio"` **[V]**

1. Legge `deploy.gitlab.env` (token personale di GitLab).
2. Aggiorna una copia locale del repository GitLab in `.gitlab-clone/`.
3. Esporta **solo i file tracciati dell'ultimo commit** (`git archive HEAD`) e li copia in `mimic-website/`, cancellando lì tutto ciò che non è tracciato. Le modifiche non ancora in un commit non vengono inviate; i file ignorati da git non possono finire su GitLab.
4. Copia `scripts/gitlab-ci.root.yml` come `.gitlab-ci.yml` nella radice del repository GitLab.
5. Fa commit e push. Se non è cambiato nulla, lo dice e termina.

Non si fa mai `git push` diretto verso GitLab: il sito lì è una sottocartella di un repository più grande. **[V]**

### GitHub: `.github/workflows/deploy-github-pages.yml` **[V]**

A ogni push su `main` installa le dipendenze con Node 20, esegue `npm run build` e pubblica `out/` sul ramo `gh-pages`. Non parte se il push tocca solo `scripts/`, `updates/`, file `.md` o `.rtf`. Si può avviare a mano dalla pagina Actions.

### GitLab: `scripts/gitlab-ci.root.yml` **[V]**

A ogni push su `main` costruisce il sito con prefisso vuoto e `FORCE_NOINDEX=1` e lo pubblica su GitLab Pages. L'unico runner è sul Mac di Marco: la pipeline gira solo quando quel Mac è acceso. **[C]** affermato nel file (28/09/2026), non verificabile dal repository

## 4. Che cosa questi canali non pubblicano

- **Il database.** Le modifiche sono script `scripts/supabase-YYYY-MM-argomento.sql` che l'amministratore incolla nel SQL Editor di Supabase. Averli nel repository non significa che siano stati eseguiti. **[V]** per i file · **[C]** quali siano stati eseguiti
- **La Edge Function `gcal-sync`.** Secondo il manuale si pubblica dalla dashboard di Supabase, perché la CLI `supabase` non funziona sul Mac usato finora. **[C]**
- **Le impostazioni di Supabase** (autenticazione, segreti, attività pianificate), di Brevo, di Google Calendar e del repository privato dei backup. **[C]** descritte nel manuale, sezioni 22–24 e 28

## 5. Comandi che esistono ma sono fuori dalla procedura

| Comando | Che cosa fa | Nota |
|---|---|---|
| `npm run deploy` | Invia `out/` al ramo `gh-pages` dal computer | Lo fa già il workflow a ogni push **[V]** |
| `npm run publish:github` | `npm run build` + `npm run deploy` | Come sopra; lascia in `out/` un build con prefisso `/mimic` **[V]** |
| `npm run publish:all` | `publish:github`, poi `deploy:polimi`, poi `sync:gitlab` | Non fa commit né push, e l'ordine è diverso da quello della procedura **[V]**. Uso recente non noto **[C]** |
| Job `deploy_ftp` nella CI di GitLab | Deploy FTPS dalla pipeline, avvio manuale | Secondo il manuale non è usato **[C]** |

## 6. Che cosa non so

1. **Ogni quanto scade la password FTP** e se la scadenza viene preannunciata. Il 12/12/2026 l'accesso è stato rifiutato perché era scaduta; quella nuova è in uso dal 14/12/2026.
2. **L'indirizzo attuale del mirror GitLab Pages** e se l'ultima pipeline è riuscita (si vede in GitLab → Build → Pipelines e Deploy → Pages).
3. **Se il runner di GitLab è ancora attivo** sul Mac.
4. **La scadenza del token GitLab** in `deploy.gitlab.env`.
5. **La configurazione del server web** (reindirizzamenti, intestazioni, pagina 404): è del servizio ICT e si può solo osservare da fuori.
6. **Come è configurato l'accesso a GitHub** su un computer diverso da questo.
7. **Se il deploy FTPS funziona da una rete diversa** da quella Polimi o dalla VPN: i documenti dicono di no, non è stato riprovato.
