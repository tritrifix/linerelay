# LineRelay

**LineRelay** est une carte web interactive des transports en commun de
Dijon Métropole : tracé des lignes, arrêts, prochains passages et **position
des véhicules en temps réel**, affichés sur une carte Leaflet.

Toutes les lignes (bus et tram) sont disponibles, mais la carte n'en affiche
**qu'une seule à la fois**, choisie dans un menu déroulant. Ce choix limite le
nombre de requêtes, évite les superpositions de tracés et les artefacts
d'affichage. Une couche optionnelle montre les stations de vélos en libre-service.
Le bouton « Me localiser » place votre position sur la carte, à la demande
(voir [HTTPS et « Me localiser »](#https-et--me-localiser-)).

La légende et la barre de sélection se réduisent pour dégager la carte. Le
thème (système, clair ou sombre) se choisit dans le menu « Réglages » (⚙) ; ces réglages
sont mémorisés dans le navigateur.

Chaque véhicule en mouvement porte une **flèche de sens de marche**, et sa
fiche indique sa destination et son cap en toutes lettres. La flèche est creuse
quand le cap est estimé, et absente quand le véhicule est à l'arrêt ou que son
sens est inconnu.

Version courante : **1.2.0** — voir le [journal des modifications](CHANGELOG.md).

> **Projet indépendant.** LineRelay n'est **affilié ni à Keolis ni à Divia**,
> et n'est ni approuvé ni soutenu par ces entités. Il s'appuie uniquement sur
> des données publiques. Aucun logo ni élément de marque n'est utilisé ou
> redistribué ici.

## Stack

| Couche | Technologies |
|---|---|
| Backend | Node.js ≥ 24.22.3 (26 LTS recommandée), Express 5 |
| Données temps réel | `gtfs-realtime-bindings` (décodage protobuf GTFS-RT), `divia-api` (proxy Navitia) |
| Tracés | Python 3 (stdlib uniquement), GTFS statique |
| Frontend | JavaScript vanilla, Leaflet 1.9.4 (CDN), fonds de carte OpenStreetMap |

Aucune clé d'API n'est nécessaire.

## Installation

### Avec Docker (recommandé)

```bash
git clone git@github.com:tritrifix/linerelay.git
cd linerelay
make dev          # ou : docker compose up --build
# puis ouvrir https://localhost:3000  (PORT=8080 make dev pour un autre port)
```

Le code est monté depuis l'hôte et le serveur redémarre à chaque sauvegarde
(après un changement de branche Git, recréer le conteneur : voir la doc Docker).
Le workflow complet — développement local, publication de l'image sur GHCR,
déploiement en production — est décrit dans **[docs/DOCKER.md](docs/DOCKER.md)**.

### Sans Docker

```bash
git clone git@github.com:tritrifix/linerelay.git
cd linerelay
npm install
npm run build:traces    # télécharge le GTFS statique et génère public/traces.json
npm start               # https://localhost:3000
```

`public/traces.json` n'est pas versionné : c'est un fichier **généré** à partir
d'un jeu de données open data. Sans lui, l'application fonctionne, mais sans les
polylignes des lignes.

Un script `install.sh` automatise une installation complète sur une Ubuntu
fraîche (paquets système via `apt` et `sudo`, Node 26 LTS, dépendances Python,
tâche `cron @reboot`, démarrage). Il modifie le système : à utiliser en
connaissance de cause.

```bash
./install.sh                 # installation complète
SKIP_APT=1 ./install.sh      # saute l'étape système
SKIP_CRON=1 ./install.sh     # n'installe pas le démarrage au boot
```

## Variables d'environnement

Copiez `.env.example` en `.env` et adaptez si besoin. Aucune de ces variables
n'est un secret ; elles existent pour pouvoir viser un autre réseau ou un autre
fournisseur de flux sans toucher au code. Toutes ont une valeur par défaut.

| Variable | Rôle |
|---|---|
| `PORT` | port d'écoute du serveur, HTTPS par défaut (défaut `3000`), voir [Changer le port](#changer-le-port) |
| `VEHICLE_FEED_URL` | flux GTFS-RT « vehicle position » |
| `TRIPUPDATE_FEED_URL` | flux GTFS-RT « trip update » (retards, arrêts supprimés) |
| `VELODI_FEED_URL` | API de disponibilité des vélos en libre-service ; vide = couche désactivée |
| `VELODI_ORG_ID` | identifiant d'organisation côté fournisseur vélos (`1` = Dijon) |
| `GTFS_STATIC_URL` | jeu de données GTFS statique utilisé par `npm run build:traces` |
| `RATE_LIMIT_MAX` | requêtes `/api` autorisées par minute et par adresse IP (défaut `120`, réponse `429` au-delà) |
| `CACHE_MAX_ENTRIES` | taille maximale du cache en mémoire (défaut `2000`) |
| `HTTPS` | HTTPS sur `PORT`, activé par défaut ; `0` pour servir en HTTP |
| `TLS_HOSTS` | noms ou adresses à ajouter au certificat autosigné, séparés par des virgules |
| `TLS_CERT_FILE`, `TLS_KEY_FILE` | votre propre certificat, à la place de l'autosigné |
| `TLS_DIR` | dossier du certificat autosigné (défaut : `certs/`) |
| `TRUST_PROXY` | derrière un reverse proxy : nombre de proxys de confiance, pour limiter le débit par visiteur |

Les variables propres à Docker (`HOST_PORT`, `TZ`, `LINERELAY_IMAGE`,
`SKIP_TRACES`) sont décrites dans [docs/DOCKER.md](docs/DOCKER.md).

Le serveur lit `.env` au démarrage. Une variable déjà présente dans
l'environnement l'emporte sur le fichier, ce qui permet une surcharge
ponctuelle sans l'éditer :

```bash
PORT=8080 npm start
```

### Changer le port

`PORT` est le seul réglage à toucher, en développement comme en production :
une même valeur dans `.env` sert au serveur Node, au conteneur Docker et au
port publié sur la machine hôte.

```bash
# durablement, pour tous les modes de lancement
sed -i 's/^PORT=.*/PORT=8080/' .env      # sous macOS : sed -i '' 's/…/…/' .env

# ponctuellement, le temps d'un lancement
PORT=8080 npm start                                  # dev local
PORT=8080 ./start.sh                                 # dev local, en arrière-plan
PORT=8080 make dev                                   # dev Docker
PORT=8080 docker compose up --build                  # idem, sans make
PORT=8080 make deploy                                # production
PORT=8080 docker compose -f compose.prod.yaml up -d  # idem, sans make
```

En Docker, `PORT` change à la fois le port écouté dans le conteneur et le port
publié sur l'hôte. `HOST_PORT` ne sert qu'à dissocier les deux — par exemple
publier sur `80` derrière un reverse proxy alors que le conteneur écoute sur
`PORT` :

```bash
HOST_PORT=80 docker compose -f compose.prod.yaml up -d
```

`PORT=0` laisse le système attribuer un port libre, affiché au démarrage.

## HTTPS et « Me localiser »

Le serveur répond en **HTTPS** sur `PORT` (3000 par défaut, pas 443), avec un
certificat autosigné créé au premier démarrage. Le navigateur affiche un
avertissement à la première visite : c'est attendu pour un certificat
autosigné. Le bouton « Me localiser » centre la carte sur votre position, une
fois par appui, sans suivi ; la position reste dans le navigateur.

Derrière un reverse proxy, deux possibilités :

- le proxy attaque `https://…:3000` sans vérifier le certificat (nginx :
  `proxy_pass https://127.0.0.1:3000;`, la vérification étant désactivée par
  défaut) ;
- ou `HTTPS=0`, et le proxy termine seul le TLS. Le visiteur doit rester en
  `https://`, sans quoi le navigateur refuse la localisation.

Bon à savoir sur le certificat autosigné :

- **Adresses.** Il couvre `localhost`, `127.0.0.1` et `::1`. Ajoutez dans
  `TLS_HOSTS` le nom ou l'adresse par lesquels vous joignez le serveur, puis
  relancez-le.
- **Port.** Un certificat ne contient pas de port : changer `PORT` ne le
  modifie pas. Le navigateur, lui, voit un autre site et peut redemander
  d'accepter le certificat et d'autoriser la localisation.
- **Durée.** Il vaut 397 jours et n'est renouvelé qu'**au démarrage**, quand il
  lui reste moins d'un jour : redémarrez le serveur au moins une fois par an.
- **Votre certificat.** Avec Docker, montez les deux fichiers dans le
  conteneur et donnez à `TLS_CERT_FILE` et `TLS_KEY_FILE` leur chemin **dans le
  conteneur** ; ils doivent être lisibles par l'utilisateur `node` (uid 1000).

## Lancement et exploitation

```bash
npm start             # premier plan
./start.sh            # démarre / redémarre (PM2 si présent, sinon nohup + PID-file)
./start.sh status     # état
./start.sh stop       # arrêt
PORT=8080 ./start.sh  # autre port (voir « Changer le port »)
```

## Tests

```bash
npm test         # tests unitaires et HTTP (node:test, aucune dépendance, aucun appel réseau)
npm run check    # vérification de syntaxe des fichiers JavaScript
make test        # les deux
```

Les sources externes sont remplacées par des doublures : la suite tourne hors
ligne, en moins d'une seconde. Elle est lancée par GitHub Actions à chaque
push sur `main` et à chaque pull request vers `main`, sous Node 24.22.3 (minimum), 24 et 26.

## API HTTP

| Endpoint | Description |
|---|---|
| `GET /api/lines` | catalogue de toutes les lignes (bus + tram) |
| `GET /api/lines/meta` | métadonnées légères : `{ id, code, color, text_color, opening_time, closing_time }` |
| `GET /api/lines/delays` | retards temps réel par arrêt, toutes lignes confondues : `{ stops: { codeGTFS: { delay, skipped } } }` |
| `GET /api/lines/:lineId/delays` | même format, limité aux retards de la ligne |
| `GET /api/lines/:lineId/stops` | arrêts de la ligne |
| `GET /api/lines/:lineId/route` | tracé (une polyligne par sens) |
| `GET /api/lines/:lineId/schedules/:stopId?limit=3` | prochains passages d'un arrêt |
| `GET /api/lines/:lineId/all-schedules?limit=3` | passages de tous les arrêts |
| `GET /api/lines/:lineId/vehicles` | positions temps réel des véhicules, avec leur cap (voir [Véhicules](#véhicules)) |
| `GET /api/velodi/stations` | stations de vélos en libre-service (position, vélos et places disponibles) |
| `GET /api/health` | sonde de santé |

`:lineId` est l'identifiant Navitia (par exemple `line:CGD:L5`), encodé dans
l'URL. Les anciennes routes `/api/line5/*` restent disponibles et redirigent.

Les erreurs sont renvoyées en JSON, sous la forme `{ error, detail }` :

| Statut | Cas |
|---|---|
| `400` | URL mal encodée |
| `404` | ligne, arrêt ou route inconnus (`:stopId` doit être un arrêt de la ligne) |
| `429` | limite de débit atteinte (en-tête `Retry-After`) |
| `502` | source de données externe injoignable |

`limit` est un entier de 1 à 10 ; toute autre valeur ramène à 3. Les réponses
portent des en-têtes de sécurité (politique de contenu, `nosniff`,
`X-Frame-Options`) et les en-têtes `RateLimit-Limit` / `RateLimit-Remaining`.

### Véhicules

`GET /api/lines/:lineId/vehicles` renvoie `{ vehicles, cachedAt, stale, updatedAt }`.
Chaque véhicule porte les champs d'origine, inchangés, et depuis la version
1.1.0 des champs supplémentaires, tous optionnels pour un client existant :

| Champ | Depuis | Valeur |
|---|---|---|
| `id`, `lat`, `lon`, `tripId` | 1.0.0 | identifiant, position, course |
| `bearing` | 1.0.0 | cap brut du flux ; `null` s'il est absent **ou égal à 0** (comportement historique conservé) |
| `speed` | 1.0.0 | vitesse telle que publiée par le flux, en **km/h**, ou `null` |
| `heading` | 1.1.0 | cap en degrés dans `[0, 360)` (0 = nord, 90 = est), ou `null` |
| `headingSource` | 1.1.0 | `bearing` (cap du flux), `estimé` (déduit de deux positions successives) ou `inconnu` |
| `stopped` | 1.1.0 | `true` si le véhicule est à l'arrêt : vitesse nulle et moins de 15 m parcourus |
| `speedReliable` | 1.1.0 | `false` si la vitesse dépasse 100 km/h (valeur aberrante du flux), `null` si elle est absente |
| `directionId` | 1.1.0 | sens de la course annoncé par le flux, ou `null` |
| `destination` | 1.1.0 | nom du terminus de ce sens, ou `null` s'il ne peut pas être déterminé |

Pour afficher un sens de marche, utilisez `heading` plutôt que `bearing`.

## Architecture

```
linerelay/
├── server.js              backend Express : catalogue, API par ligne, cache TTL, statique
├── fallback_gtfs.py       repli horaires GTFS-RT (Python, best-effort)
├── tools/build_traces.py  génère public/traces.json depuis le GTFS statique
├── test/
│   ├── server.test.js     tests unitaires et HTTP, sources simulées
│   ├── heading.test.js    cap des véhicules : calcul, index, réponse HTTP
│   ├── https.test.js      certificat, démarrage, sonde de santé
│   └── locate.test.js     bouton « Me localiser », thème et panneaux (DOM factice)
├── public/
│   ├── index.html         page + menu déroulant + légende + Leaflet (CDN)
│   ├── style.css
│   ├── app.js             carte, sélecteur, arrêts, popups, véhicules et leur sens de marche, MàJ 30 s
│   └── traces.json        généré, non versionné
├── Dockerfile             image multi-étages (npm, tracés GTFS, runtime)
├── compose.yaml           développement local, rechargement à chaud
├── compose.prod.yaml      déploiement : tire l'image publiée sur GHCR
├── Makefile               raccourcis : dev, build, smoke, push, deploy
├── docker/                requirements Python du repli, élagage de node_modules
├── docs/DOCKER.md          workflow dev → image → production
├── .github/workflows/     tests ; build, vérification et publication de l'image sur GHCR
├── install.sh / start.sh  installation hors conteneur
├── CHANGELOG.md           journal des modifications, version par version
└── .env.example
```

Chaque ressource est mise en cache avec un TTL ; en cas d'échec réseau, le
serveur renvoie la dernière valeur connue avec un drapeau `stale`. Les appels
simultanés à une même source sont mutualisés, chaque source a un délai maximal
de 5 secondes, et un échec n'est pas retenté pendant 5 secondes. Le flux des
véhicules est décodé une fois puis indexé par ligne (TTL 10 s) : changer de
ligne ne déclenche aucune requête réseau supplémentaire.

**Cap des véhicules** — le cap vient du champ `bearing` du flux. À défaut, il
est estimé par l'azimut entre deux positions successives distantes d'au moins
15 m ; le serveur garde pour cela une position de référence par véhicule, en
mémoire, pendant 5 minutes au plus. Le flux annonce parfois un cap opposé au
sens de marche réel : un `bearing` démenti par un déplacement net (écart d'au
moins 120° sur au moins 40 m) cède au cap estimé. Les caps estimés ou inconnus
et les vitesses écartées sont signalés dans les logs (ligne `[cap]`). Cette
mémoire est propre au processus : elle est perdue au redémarrage, et vide tant
qu'aucun visiteur n'a interrogé l'API.

**Destination** — le terminus d'un sens est l'arrêt le plus proche de la fin
du tracé de ce sens. Il est absent si l'image a été construite sans tracés
(`SKIP_TRACES=1`) ou si le flux ne donne pas le sens de la course.

**Correspondance ligne Navitia ↔ route GTFS** — le `route_id` GTFS vaut
`4-<short_name>`. Le code Navitia s'y relie en retirant son préfixe
alphabétique quand le reste est numérique (`B10`→`4-10`, `R30`→`4-30`,
`BC61`→`4-61`), sinon à l'identique (`L5`→`4-L5`, `T1`→`4-T1`).

## Sources de données

| Donnée | Source |
|---|---|
| Lignes, arrêts, horaires | API Navitia via le paquet npm `divia-api` |
| Positions des véhicules | flux GTFS-RT *vehicle position*, proxy [transport.data.gouv.fr](https://transport.data.gouv.fr) |
| Retards, arrêts supprimés | flux GTFS-RT *trip update*, même proxy |
| Tracés des lignes | GTFS statique (`shapes.txt`) publié sur [data.gouv.fr](https://www.data.gouv.fr) |
| Fonds de carte | [OpenStreetMap](https://www.openstreetmap.org/copyright) — © les contributeurs OpenStreetMap, ODbL |
| Vélos en libre-service | API de disponibilité de l'exploitant (backend Cykleo) |

Les jeux de données GTFS et GTFS-RT de Dijon Métropole sont publiés en open
data sur transport.data.gouv.fr et data.gouv.fr.

> ⚠️ **À vérifier avant toute diffusion publique :** la licence exacte de
> chaque jeu de données utilisé (fiche du producteur sur data.gouv.fr —
> généralement ODbL ou Licence Ouverte, avec obligation d'attribution), ainsi
> que les conditions d'usage de l'API de disponibilité des vélos, qui n'est pas
> un flux open data documenté.

## Licence

Code sous licence ISC (voir `package.json`). Les données affichées restent
soumises aux licences de leurs producteurs respectifs.
