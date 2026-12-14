# Stato del progetto e attività

Aggiornato al 13/12/2026 (attività 12 e 13 aggiunte lo stesso giorno); il 14/12/2026 è stato registrato il deploy FTPS riuscito (riga "Produzione" e attività 1 e 3) l'esito delle prove sul sito vero (attività 3) l'esecuzione dello script SQL di dicembre (attività 2) e la chiusura delle attività 4, 5 e 6. Contiene solo ciò che si può confermare: dal codice, da un comando eseguito, oppure da una fonte indicata. L'elenco completo dei limiti noti è in [`MANUALE_SITO.md`](../MANUALE_SITO.md), sezione 31.

**Come leggere le sigle**

- **[V]** verificato nel codice o nei file del repository il 13/12/2026.
- **[P]** provato eseguendo un comando (data indicata).
- **[C]** da confermare: riportato dal manuale o da conversazioni precedenti, non verificabile dal repository.

Questo file invecchia in fretta: chi chiude un'attività la toglie da qui e aggiorna la data.

---

## 1. Stato verificato il 13/12/2026

| Cosa | Stato | |
|---|---|---|
| Repository | Alla stesura di questi documenti `main` era al commit `a156e5c`, uguale a `origin/main` su GitHub; i documenti sono nel commit successivo | **[P]** |
| Produzione `www.mimic.polimi.it` | Risponde `200` su `/`, `/news/`, `/lab/`, `/research/`, `/team/`, `/publications/`. In linea c'è il build del **14/12/2026** (deploy FTPS di quel giorno, dal commit `8b03705`), che contiene le correzioni del 12/12 | **[P]** 14/12/2026 |
| Mirror GitHub Pages | Risponde `200`; ultime esecuzioni del workflow riuscite (12/12/2026). Contiene già le correzioni del 12/12 | **[P]** |
| Mirror GitLab | Sincronizzato il 12/12/2026. Stato della pipeline e di Pages non verificato | **[P]** 12/12 · **[C]** |
| Controllo dei tipi | `npx tsc --noEmit`: nessun errore | **[P]** |
| Lint | `npm run lint`: nessun errore, avvisi noti | **[P]** |
| Dati | I sei file JSON sono validi; nessun `id` doppio in pubblicazioni e news; gallerie e didascalie delle news della stessa lunghezza | **[P]** |
| Build | `npm run build:polimi`: 32 pagine, 305 file, 43 MB | **[P]** |
| Server di sviluppo | `npm run dev`: `200` su `/`, `/news/`, `/publications/`, `/research/cardiac-tissue/`, `/lab/` | **[P]** |
| Contenuti | 107 pubblicazioni (id più alto 108), 39 news (id più alto 40), 2 PI e 24 membri, 5 grant correnti e 21 passati, 12 topic di ricerca | **[P]** |
| Automazione "Keep Supabase Alive" (GitHub Actions) | Ultima esecuzione riuscita il 12/12/2026 | **[P]** |
| Backup settimanale del database (repository privato) | Ultime tre esecuzioni riuscite: 23/11, 30/11, 7/12/2026 | **[P]** |

## 2. Attività aperte

### In attesa di Marco o di terzi

1. **Chiusa il 14/12/2026: deploy in produzione delle correzioni del 12/12/2026** (commit `330f914`: i PDF nella Home del Lab Manager, l'esportazione dei PDF). Il 12/12 il server FTP aveva rifiutato l'accesso con `530 Login incorrect` perché la password FTP era scaduta. Il 14/12 Marco ha messo la nuova password in `deploy.polimi.env` e il deploy è riuscito al primo tentativo. **[P]** 14/12/2026: `Last-Modified` di `/lab/index.html` = 14/12/2026 09:18 GMT; `index.html` in linea identico a quello del build. La voce resta qui solo per non cambiare la numerazione delle altre.
2. **Chiusa il 14/12/2026: `scripts/supabase-2026-12-signup-code-on-reactivation.sql` è stato eseguito in produzione.** Il controllo fatto da Marco dal SQL Editor di Supabase il 14/12/2026 dava `trigger_on_every_change = false` (script non eseguito); Marco lo ha eseguito lo stesso giorno e la query di controllo che chiude lo script ha poi dato `trigger_on_every_change = true`, `stray_codes = 0`, `active_without_account_or_code = 0`. **[P]** 14/12/2026, valori riferiti da Marco. Il rientro di un alumno non è stato provato sul database vero. **[C]**
   Controllo: `SELECT tgattr::text = '' FROM pg_trigger WHERE tgname = 'trg_lab_issue_signup_code';` deve restituire `true`.
3. **Chiusa il 14/12/2026: prova sul sito vero delle due correzioni del Lab Manager** (in linea dal deploy del 14/12/2026). Provate da Marco su `www.mimic.polimi.it`: Home → Documents Available apre il PDF; Admin → Backup → Download All PDFs (ZIP) scarica lo ZIP. **[P]** 14/12/2026: lo ZIP scaricato è integro, contiene 4 PDF (1 in `Manuals`, 3 in `Other`) e `manifest.json`, senza cartella `trash`. In passato è stato cancellato almeno un manuale (indicato da Marco), quindi la cartella `trash/` esisteva e la correzione è stata messa alla prova. Marco non ha visto il messaggio verde "PDFs downloaded successfully": secondo il codice resta visibile 5 secondi dopo l'avvio dello scaricamento; non riverificato sul sito vero. **[C]**
4. **Chiusa il 14/12/2026: pubblicazione 108, forma del quarto autore.** Deciso da Marco: resta il doppio cognome, "Torres Garcia, R.", come è già sul sito (l'editore lo indicizza come "Garcia, R.T."). Nessuna modifica a `publications.json`.
5. **Chiusa il 14/12/2026: `scripts/supabase-2026-11-closure-days.sql` risulta eseguito in produzione.** Controllo fatto da Marco dal SQL Editor di Supabase: il trigger `bookings_enforce_closures` e la funzione `lab_closure_on` esistono, e `app_settings` contiene 2 periodi di chiusura. **[P]** 14/12/2026, valori riferiti da Marco
   Controllo: `SELECT tgname FROM pg_trigger WHERE tgname = 'bookings_enforce_closures';` deve restituire una riga.
6. **Chiusa il 14/12/2026: calendario Google delle assenze condiviso** con i membri, in sola lettura. Fatto da Marco (riferito il 14/12/2026). **[C]** non verificabile dal repository
7. **Al passaggio di consegne:** cambiare l'indirizzo di risposta (`reply_to`) dei recap via e-mail (manuale, sezione 22.2). **[C]**
8. **Topic Liver: mancano due immagini.** `public/images/research/liver.jpg` (immagine della card nella pagina Research: oggi la card mostra un riquadro grigio, su desktop e su telefono) e `public/images/research/liver-dili.jpg` (figura dell'unica sezione nella pagina del topic, che esce senza figura). **[P]** visto in locale il 13/12/2026 a 1440 e a 390 px. Nel progetto non esiste un'immagine adatta, nemmeno in `assets-originals/`. Deciso da Marco il 13/12/2026: per ora resta così; quando sarà disponibile un'immagine adatta si valuterà come usarla. `research.json` indica già i due percorsi: basterà aggiungere i file.

### Documentazione per il passaggio a Claude Code

9. `docs/ARCHITETTURA.md`, `docs/DEPLOY.md`, `docs/STATO_E_ATTIVITA.md` e `CLAUDE.md` (nuovi), con le modifiche collegate a `README.md`, `MANUALE_SITO.md` e alla regola di Cursor, sono stati scritti il 13/12/2026 e approvati da Marco prima del commit. Push e sincronizzazione su GitLab avvengono solo su sua richiesta. **[P]**

### Da decidere

10. **Due serie di istruzioni per assistenti:** `.cursor/rules/site-operations.mdc` (Cursor) e `CLAUDE.md`. Se si lavora solo con Claude Code, decidere se mantenere la prima: due copie tendono a divergere.
11. **`npm run publish:all`, `publish:github`, `deploy`** e il job `deploy_ftp` di GitLab: esistono ma sono fuori dalla procedura (vedi [`DEPLOY.md`](DEPLOY.md), sezione 5). Decidere se tenerli.
12. **Lab Manager: proposte del 2026 da valutare.** Vengono da conversazioni di settembre–ottobre 2026 **[C]**; accanto a ciascuna c'è ciò che si è trovato, o non trovato, nel codice il 13/12/2026 con una ricerca **[V]**. Una ricerca senza risultati non dimostra che il lavoro non sia stato fatto in un'altra forma. Sono modifiche al Lab Manager: ciascuna va decisa e chiesta in modo specifico.
    - *Segnalare un guasto di uno strumento* (stato aperto o risolto, avviso a chi prenota, collegamento diretto allo strumento): nessuna traccia trovata in `components/lab/`, `lib/` e `scripts/`.
    - *Messaggi di conferma dopo ogni operazione e annullamento rapido di un prelievo di reagente*: nessun componente per i messaggi di conferma trovato nel Lab Manager. Esiste però la cronologia (`components/lab/HistoryPanel.tsx`), che permette di riportare una riga a una versione precedente: da valutare se basta.
    - *Registro attività oltre le ultime 500 righe* (un avviso, oppure "carica altre"): `fetchLogEntries` in `lib/supabase-data.ts` carica ancora al massimo 500 righe; il limite è descritto nel manuale. Non ho cercato se la pagina lo segnali a chi la usa.
    - *Dividere `components/lab/AdminPage.tsx` in un file per scheda*: oggi è un file unico di 3003 righe; non esiste una cartella `components/lab/admin/`.
13. **Lab Manager: verificare le finestre con la tastiera.** In sei pagine (`WishlistPage`, `ReagentsPage`, `DashboardPage`, `CryoPage`, `AbsencesPage`, `InstrumentsPage`) alcune finestre sono scritte direttamente nella pagina e non usano la gestione condivisa di fuoco, tasto Escape e ruolo di finestra (`components/ui/useDialogA11y.ts`), che le altre finestre del Lab Manager usano. **[V]** con una ricerca nel codice. Il comportamento nel browser non è stato provato: da controllare prima di decidere se intervenire.

## 3. Problemi noti

Confermati oggi nel codice. Nessuno è urgente.

**Sito pubblico**

- In `research.json` tredici sezioni indicano un'immagine che non esiste in `public/`. Due hanno un video al suo posto; le altre undici escono senza figura. **[P]**
- Sempre in `research.json`, il topic Liver indica come immagine della card `liver.jpg`, che non esiste: nella pagina Research la card mostra un riquadro grigio (vedi attività 8). È l'unica delle dodici card senza immagine. **[P]** 13/12/2026
- Pubblicazioni correlate ai topic: il confronto è per parti di parola. Nel topic Liver quattro degli undici articoli sono trovati per la parola "delivery"; il topic Respiratory non ne trova nessuno. **[P]**
- Pagina Network: i due link verso Grants e Contact sono scritti senza prefisso (`href="/grants"`, `href="/contact"`) e quindi non funzionano sul mirror GitHub. In produzione sì. **[V]**
- Non esistono test automatici. **[V]**
- File non usati: `components/ContactForm.tsx`, `data/collaborations.json`, il pacchetto `react-leaflet`. **[V]**
- Un indirizzo inesistente mostra la pagina 404 di Apache, non quella del sito; manca l'intestazione `Permissions-Policy`. Dipende dal server. **[C]** visto il 12/12/2026

**Lab Manager**

- `components/lab/AdminPage.tsx`, righe 311 e 430: i messaggi di archiviazione e cancellazione di un utente invitano ancora a disattivare l'account nella dashboard di Supabase. Secondo gli script SQL ora lo fa il database. **[V]** il testo · **[C]** il comportamento in produzione
- Una modifica a `lab_users` fatta dal SQL Editor viene rifiutata dal trigger `protect_lab_user_fields`; la procedura è nel manuale, sezione 21. **[P]** 12/12/2026, su un database di prova
- Gli altri limiti (PDF fuori dal backup automatico, nessun aggiornamento in tempo reale, fiale non modificabili, filtri del registro, import CSV, assenze e festività, piano gratuito di Supabase) sono nel manuale, sezione 31. **[C]** non riverificati oggi

## 4. Decisioni recenti

**Confermate dal codice o dalla cronologia di git** **[V]**

| Quando | Decisione | Dove si vede |
|---|---|---|
| 12/12/2026 | Ogni membro attivo senza accesso ha un codice di registrazione, anche un alumno che rientra; un codice esistente non viene mai sostituito | commit `330f914`, script SQL di dicembre |
| 12/12/2026 | I PDF si aprono sempre con un indirizzo firmato; l'esportazione salta la cartella `trash/` | commit `330f914` |
| 12/12/2026 | `MANUALE_SITO.md` è il documento di riferimento; gli altri documenti sono stati allineati al codice | commit `d100c0d`, `6f52389` |
| dicembre 2026 | Assenze e smart working copiati su Google Calendar da una Edge Function avviata dal database | commit `d41483c`, `8364fe9` |
| 28/09/2026 | Il backup settimanale del database gira su GitHub Actions in un repository privato, non su GitLab, perché l'unico runner GitLab è un Mac personale | commenti in `scripts/ci-db-backup.sh`, `scripts/gitlab-ci.root.yml` |
| 26/09/2026 | Mappa della pagina Network su OpenStreetMap, dopo che il servizio precedente ha iniziato a richiedere una chiave | commento in `components/NetworkMap.tsx` |
| 26/09/2026 | Il deploy FTPS svuota e ricarica la cartella remota: lo scambio di cartelle non è permesso dal server | commenti in `scripts/deploy-polimi-ftp.sh` |
| settembre 2026 | Su GitLab vanno solo i file tracciati da git: per costruzione, i file ignorati non possono finirci | commento in `scripts/sync-gitlab.sh` |
| 2026 | L'host canonico è `www.mimic.polimi.it`; i mirror GitHub e GitLab non sono indicizzabili | `app/layout.tsx`, `scripts/gitlab-ci.root.yml` |
| 2026 | `/join` è solo un rimando a `/contact`; `/lab` è escluso dai motori con un meta tag e non con `robots.txt` | commenti in `app/join/page.tsx`, `app/robots.ts` |

**Riportate da conversazioni precedenti, non ricavabili dal codice** **[C]**

- Primavera 2026: si è provato a fare di GitLab Pages il canale principale dietro il dominio del Politecnico. Il servizio ICT ha riferito che il reverse proxy non era affidabile; la produzione è rimasta sull'FTPS. La storia è riassunta in `DEPLOY_FTPS.md`.
- Le foto del team non sono state ricompresse ulteriormente: proposta fatta e rifiutata nella primavera 2026.

## 5. Che cosa non si può confermare dal repository

- Quali script SQL sono stati eseguiti sul database in produzione.
- Le impostazioni del progetto Supabase (autenticazione, segreti, attività pianificate) e lo stato della Edge Function pubblicata.
- La configurazione di Brevo, del calendario Google e del repository privato dei backup, a parte l'esito delle ultime esecuzioni.
- La configurazione del server web del Politecnico.
- Chi, oltre a Marco, ha accesso ai vari servizi e dove sono custodite le credenziali (il manuale, sezione 28, dice dove dovrebbero essere).
