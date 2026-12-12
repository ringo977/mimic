# Deploy del sito MiMic via FTPS

Scheda tecnica del deploy del sito statico Next.js sul server FTPS del
Politecnico che ospita `www.mimic.polimi.it`: parametri del server, perché le
impostazioni sono quelle che sono, cosa fa lo script.

> Allineato al codice il 12 dicembre 2026. La procedura completa di
> pubblicazione (tre canali, controlli finali) è in
> [`MANUALE_SITO.md`](MANUALE_SITO.md), sezioni 14 e 15: se questo documento
> e il manuale si contraddicono, vale il manuale.

---

## 1. Parametri del server

| Parametro | Valore |
|---|---|
| Host | `131.175.186.58` (hostname interno: `web462.dmz.polimi.it`) |
| Porta | `2121` (FTPS esplicito su porta non standard) |
| User | `mimic` |
| Password | nel file locale `deploy.polimi.env` (gitignored), **mai nel repo** |
| Directory di destinazione | `htdocs-SSL/` |
| URL pubblico | `https://www.mimic.polimi.it` (indirizzo canonico) |

`https://mimic.polimi.it` (senza `www`) risponde con un 301 verso `www`,
conservando il percorso (verificato il 12/12/2026). Lo fa la configurazione
del server, insieme alle intestazioni di sicurezza principali: il file
`public/.htaccess` viene caricato ma **ignorato** (`AllowOverride None`,
verificato il 26/09/2026), tanto che la pagina 404 del sito non è servita e
l'intestazione `Permissions-Policy` manca. Ciò che dipende dal server si chiede
a ICT (`hosting@polimi.it`).

### Particolarità del server da tenere a mente

- **Certificato self-signed** intestato a `web462.dmz.polimi.it`: la verifica
  standard fallisce sempre. Lo script lo **verifica contro una copia locale**
  (`deploy.polimi.cert.pem`, gitignored) se il file esiste; se manca, prosegue
  senza verifica e lo dice con un avviso. Per scaricare la copia (con la VPN
  attiva):

  ```bash
  openssl s_client -connect 131.175.186.58:2121 -starttls ftp </dev/null \
    2>/dev/null | openssl x509 > deploy.polimi.cert.pem
  ```

  Se ICT rinnova il certificato la verifica fallisce: riscaricarlo con lo
  stesso comando.
- **Il canale dati TLS è instabile**: con `ftp:ssl-protect-data true` (default)
  i trasferimenti vanno a 60–300 B/s e si bloccano con errori
  `426 Failure reading network stream`. Va disattivata la cifratura del
  canale dati (`set ftp:ssl-protect-data false`). Il login resta cifrato,
  i file viaggiano in chiaro — accettabile per un sito pubblico.
- **`SITE CHMOD` non supportato**: il server non accetta i comandi per
  modificare i permessi (`MFF` e `SITE CHMOD`). Si evitano con
  `set ftp:use-site-chmod false` e `mirror --no-perms`.
- **Modalità passiva obbligatoria** (`set ftp:passive-mode true`).
- **Raggiungibile solo dalla rete del Politecnico** o con la VPN
  GlobalProtect attiva (copre la subnet `131.175.0.0/16`). Verifica:
  `route -n get 131.175.186.58` deve passare da un'interfaccia `utun*`.
- **La cartella superiore a `htdocs-SSL/` non è scrivibile** (`mkdir` → 550,
  verificato il 26/09/2026): non si può caricare in una cartella nuova e
  scambiarla con quella in linea (vedi sezione 3).

### Tempi

- `out/` oggi: circa **40 MB, 305 file** → upload completo in **1–3 minuti**.
- Dato storico (primavera 2026, 296 file / 100 MB): ~5 minuti, ~310 KiB/s.
- Mirror su cartella già piena del deploy precedente: **si blocca** (sezione 4).

---

## 2. Build per il server Polimi

Il sito è un export statico Next.js (`output: 'export'`). In `next.config.js`
il `basePath` dipende dalla variabile d'ambiente `BASE_PATH`:

- `/mimic` è il default dei build di produzione, e serve al mirror
  **GitHub Pages** (`ringo977.github.io/mimic/`);
- per `www.mimic.polimi.it` (radice del dominio) deve essere **vuoto**:
  `npm run build:polimi` (= `BASE_PATH= next build`). Lo fa già lo script di
  deploy.

`trailingSlash: true` non va tolto: fa creare `lab/index.html`, senza il quale
Apache risponde 403 su `/lab/`.

Il build scrive la cartella `out/`, pronta per l'upload.

---

## 3. Comando di deploy

Dalla radice del progetto, con la VPN attiva (o dalla rete Polimi):

```bash
npm run deploy:polimi                 # build + upload
SKIP_BUILD=1 npm run sync:polimi      # solo upload di un out/ già costruito con build:polimi
```

Prerequisiti: `brew install lftp`; `deploy.polimi.env` copiato da
`deploy.polimi.env.example` e compilato.

> ⚠️ **Apici singoli obbligatori se la password contiene caratteri speciali**
> (`!`, `;`, spazi, `$`, ...). `deploy.polimi.env` viene caricato con `source`
> da bash: senza apici una password tipo `abc;xyz` viene interpretata come
> comando e il deploy fallisce subito con `command not found`. Scrivere
> sempre `FTP_PASS='...'`.

### Cosa fa `scripts/deploy-polimi-ftp.sh`

1. Legge `deploy.polimi.env`; si ferma se manca o se `lftp` non è installato.
2. Esegue `npm run build:polimi` (salvo `SKIP_BUILD=1`).
3. Toglie `.DS_Store` e `.gitkeep` da `out/`.
4. Sceglie le impostazioni TLS: certificato verificato contro
   `deploy.polimi.cert.pem` se c'è, altrimenti nessuna verifica (con avviso).
5. **Tentativo A — upload + swap:** carica in `htdocs-SSL.new/` e poi scambia
   le cartelle. Sul server Polimi **fallisce sempre** (cartella superiore non
   scrivibile): l'avviso "Swap deploy failed" è normale. Il ramo resta nello
   script nel caso la configurazione dell'hosting cambi.
6. **Ripiego B — svuota e ricarica:** `cd htdocs-SSL`, `glob -a rm -rf *`,
   poi `mirror -R --parallel=2 --no-perms out .`. Durante l'upload (1–3
   minuti) il sito può rispondere con errori.
7. Stampa "Done". **Non controlla che il sito risponda**: farlo a mano, ad
   esempio `curl -s -o /dev/null -w "%{http_code}\n" https://www.mimic.polimi.it/`.

### Impostazioni lftp usate (da non cambiare)

| Impostazione | Scopo |
|---|---|
| `set ftp:ssl-force true` | Forza FTPS (rifiuta il ripiego in chiaro) |
| `set ftp:ssl-protect-data false` | Canale dati in chiaro (necessario per la velocità) |
| `set ssl:verify-certificate true` + `ssl:ca-file` + `ssl:check-hostname false` | Con `deploy.polimi.cert.pem`: verifica contro la copia locale. Il file viene copiato in `/tmp` perché lftp non apre percorsi con spazi |
| `set ssl:verify-certificate false` | Solo se la copia del certificato manca |
| `set ftp:passive-mode true` | Modalità passiva |
| `set ftp:use-site-chmod false` | Non invia `SITE CHMOD` |
| `set ftp:use-mdtm false` | Non interroga i timestamp remoti |
| `set cmd:fail-exit true` | Un comando fallito ferma tutto: un `cd` fallito non deve mai diventare un `rm -rf` nella cartella sbagliata |
| `lftp --norc` | Ignora `~/.lftprc`, che potrebbe riattivare le opzioni sopra |
| `glob -a rm -rf *` | `-a` = tutti i tipi di voce. Senza, `glob` espande solo i file e le cartelle (`_next/`, `images/`, …) non venivano mai svuotate (trovato il 26/09/2026). `*` non prende i dotfile: `.htaccess` sopravvive e viene poi sovrascritto dal mirror |
| `mirror -R --no-perms --parallel=2` | Upload (locale → remoto), senza replicare i permessi Unix, due file alla volta |

### Comando lftp equivalente, per un'emergenza

Se lo script non fosse utilizzabile, questo è il nocciolo del ripiego B. Va
lanciato dalla radice del progetto dopo `npm run build:polimi`, con la
password nella variabile d'ambiente `FTP_PASS` (non scriverla nel comando: resta
nella cronologia della shell).

```bash
lftp --norc -u "mimic,$FTP_PASS" -e "
  set ftp:ssl-force true;
  set ftp:ssl-protect-data false;
  set ssl:verify-certificate false;
  set ftp:passive-mode true;
  set ftp:use-site-chmod false;
  set ftp:use-mdtm false;
  set cmd:fail-exit true;
  cd htdocs-SSL;
  glob -a rm -rf *;
  mirror -R --parallel=2 --no-perms out .;
  bye
" ftp://131.175.186.58:2121
```

---

## 4. Lezione importante: NON usare mirror su una cartella già piena

Durante i test è emerso che `mirror` **si blocca** quando la cartella remota
contiene già i file di un deploy precedente (anche identici): carica solo i
file "extra" del locale e poi entra in un ciclo di confronti che gira a
60–300 B/s. Su trecento file ci mette ore o non finisce mai.

**Soluzione adottata**: svuotare prima `htdocs-SSL/` con `glob -a rm -rf *`
e poi caricare da zero. Lo svuotamento è quasi istantaneo e l'upload va alla
velocità piena. Il prezzo è qualche minuto di sito incompleto a ogni deploy.

Un mirror incrementale (`mirror --only-newer --ignore-time --no-perms`) non è
stato messo a punto: nelle prove ha dato comportamenti imprevedibili.

---

## 5. GitLab CI/CD

Il repository GitLab è `gitlab.polimi.it/DEIB/mimic`, un monorepo: il sito sta
nella sottocartella `mimic-website/`. Il `.gitlab-ci.yml` vero sta nella
**radice del monorepo** ed è versionato qui come `scripts/gitlab-ci.root.yml`:
`scripts/sync-gitlab.sh` lo copia a ogni sync (modificare quello, non la copia
in `.gitlab-clone/`).

La pipeline, a ogni push su `main`:

- `build`: `npm ci --legacy-peer-deps` e build con `BASE_PATH=` e
  `FORCE_NOINDEX=1` (il mirror non deve essere indicizzato);
- `pages`: pubblica `out/` su GitLab Pages (`mimic-XXXXXX.pages.gitlab.polimi.it`),
  limite 100 MB;
- `deploy_ftp`: **manuale e non usato**. È lo stesso "svuota e ricarica" via
  lftp, e richiederebbe la variabile `FTP_PASS` in GitLab → `DEIB/mimic` →
  Settings → CI/CD → Variables (Protected + Masked), oggi non necessaria.

**Il deploy in produzione non passa da GitLab**: si fa dal proprio computer con
`npm run deploy:polimi`. Un push o un sync **non** aggiornano
`www.mimic.polimi.it`.

Attenzione: il progetto **non ha runner condivisi**. L'unico runner è
`gitlab-runner` sul Mac di Marco (Homebrew, executor `shell`): le pipeline
girano solo con quel Mac acceso e `image:` viene ignorato. Chi subentra registra
un proprio runner, o accetta un mirror GitLab Pages non aggiornato. Se un giorno
si volesse usare `deploy_ftp`, il runner dovrebbe anche poter raggiungere
`131.175.186.58:2121` e le porte del canale dati passivo.

---

## 6. Storia: il vecchio redirect verso GitLab Pages

Nella primavera 2026, quando questo documento è nato, `mimic.polimi.it`
rispondeva con un **redirect 301** verso GitLab Pages e i file caricati in
`htdocs-SSL/` non erano serviti. Quel redirect non esiste più: **il sito in
linea è quello caricato via FTPS**. Verifica (eseguita il 12/12/2026):

```bash
curl -sI https://www.mimic.polimi.it/ | head -1                  # HTTP/1.1 200 OK
curl -sI https://mimic.polimi.it/ | grep -i -E '^(HTTP|location)'  # 301 → https://www.mimic.polimi.it/
```

Se un giorno la risposta tornasse a essere un 301 verso
`*.pages.gitlab.polimi.it`, il VirtualHost è tornato a una configurazione
vecchia: scrivere a `hosting@polimi.it`.

---

## 7. Checklist operativa rapida

- [ ] `out/` sotto i 100 MB: `npm run build:polimi && du -sh out/` (oggi ~40 MB, ~305 file)
- [ ] Rete Polimi o VPN GlobalProtect attiva
- [ ] `deploy.polimi.env` presente, password tra apici singoli
- [ ] `npm run deploy:polimi` (oppure `SKIP_BUILD=1 npm run sync:polimi` subito dopo il build)
- [ ] Atteso nell'output: "Swap deploy failed" → "Done (wipe + reload)"
- [ ] Verifica (attesi tre `200`):
      `for p in / /news/ /lab/; do curl -s -o /dev/null -w "%{http_code}  $p\n" "https://www.mimic.polimi.it$p"; done`
