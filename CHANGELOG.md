# Journal des modifications

Les changements notables de LineRelay, version par version. Le format suit
[Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) et les numéros de
version le [versionnage sémantique](https://semver.org/lang/fr/).

Un tag Git `vX.Y.Z` publie l'image `ghcr.io/tritrifix/linerelay` sous les tags
`X.Y.Z`, `X.Y`, `X` et `latest` (voir [docs/DOCKER.md](docs/DOCKER.md)).

## [1.2.0] - 2026-12-18

### Ajouté

- Menu « Réglages » (⚙) : thème système, clair ou sombre. En sombre, les
  tuiles OpenStreetMap sont inversées par le navigateur.
- Légende et barre de sélection réductibles, état mémorisé ; panneaux
  translucides.
- Bouton « Me localiser » : centre la carte sur la position de l'utilisateur,
  une fois par appui, sans suivi continu (#21).
- HTTPS intégré, avec certificat autosigné ou fourni (`HTTPS`, `TLS_HOSTS`,
  `TLS_CERT_FILE`, `TLS_KEY_FILE`, `TLS_DIR`).

### Modifié

- **Rupture : le serveur répond en HTTPS par défaut** sur `PORT`. Un reverse
  proxy existant doit passer son upstream en `https://`, ou définir `HTTPS=0`.
- La sonde de santé vient de l'image (`node server.js --healthcheck`) ; les
  fichiers Compose ajoutent un volume `certs`. Mettez à jour
  `compose.prod.yaml` en même temps que l'image.
- Les fiches ne s'ouvrent plus sous la barre supérieure.
- Le statut « À jour » passe en bas de l'écran.
- La légende ne décrit que ce qui est affiché sur la carte.
- `Permissions-Policy` autorise la géolocalisation pour l'application seule.

## [1.1.3] - 2026-12-18

### Modifié

- Dépendances Python du repli GTFS-RT : `protobuf` 7.37.0, `certifi`
  2026.11.20, `charset-normalizer` 3.5.3, `idna` 3.22.
- Actions GitHub : `docker/build-push-action` 7.4.0, `actions/setup-node` 7.2.0.
- **Version minimale de Node portée de 22 à 24.22.3** (`engines`), exigée par
  `gtfs-realtime-bindings` 3.0.0. La CI teste Node 24.22.3, 24 et 26.
- `gtfs-realtime-bindings` (npm) 3.0.0.
- Image Docker : `node:26-bookworm-slim` actualisée (Node 26.15.1).

## [1.1.2] - 2026-11-15

### Modifié

- Passage à Node.js 26 (LTS « Lithium ») : image Docker `node:26-bookworm-slim`
  (épinglée par empreinte), `install.sh` (NodeSource 26.x), documentation.
  Node 20 est en fin de support.
- Version minimale de Node portée de 18 à 22 (`engines`). La CI teste
  désormais Node 22, 24 et 26.

### Corrigé

- `install.sh` : les dépendances Python du repli GTFS-RT s'installent dans un
  virtualenv `.venv` (Ubuntu 24.04 et Debian 12 refusent `pip install --user`) ;
  `start.sh` place `.venv/bin` en tête du `PATH`.

## [1.1.1] - 2026-11-15

Version de maintenance : aucun changement de l'application ni de son API.

### Modifié

- `package.json` aligné sur la version publiée.
- Documentation alignée sur le code : tags d'image réels (sans préfixe « v »),
  comparatif développement / production, direction des véhicules et champs de
  `GET /api/lines/:lineId/vehicles`, procédure de sortie d'une version.
- `start.sh` : le processus PM2 s'appelle désormais `linerelay` ; l'ancien nom
  est encore arrêté lors d'une mise à jour.

### Ajouté

- Ce journal des modifications.

## [1.1.0] - 2026-11-15

### Ajouté

- **Direction des véhicules** : flèche de sens de marche autour de chaque
  véhicule, tournée selon son cap ; creuse quand le cap est estimé, absente
  quand le véhicule est à l'arrêt ou que son sens est inconnu. La fiche du
  véhicule donne sa destination et son cap en toutes lettres, et la légende
  explique la flèche.
- `GET /api/lines/:lineId/vehicles` : champs optionnels `heading`,
  `headingSource` (`bearing`, `estimé`, `inconnu`), `stopped`, `speedReliable`,
  `directionId` et `destination`. Les champs existants sont inchangés.
- Estimation du cap à partir de deux positions successives quand le flux ne le
  fournit pas, ou quand son `bearing` est démenti par le déplacement constaté.
- Interface adaptée aux téléphones, aux tablettes et aux grands écrans ;
  légende repliable sur petit écran.
- Limite de débit de l'API (`RATE_LIMIT_MAX`, réponse `429`), borne du cache en
  mémoire (`CACHE_MAX_ENTRIES`), prise en charge d'un reverse proxy
  (`TRUST_PROXY`) et en-têtes de sécurité HTTP.
- `GET /api/lines/:lineId/delays` : retards limités à la ligne demandée.
- Suite de tests `node:test`, sans dépendance ni appel réseau, lancée par
  GitHub Actions sous Node 18 et Node 20.
- Vérification de l'image sous les contraintes de production avant sa
  publication sur GHCR.

### Modifié

- Les véhicules ne sont plus redessinés à chaque rafraîchissement : les
  marqueurs sont conservés, et une fiche ouverte le reste.
- Une vitesse supérieure à 100 km/h, valeur aberrante du flux, n'est plus
  affichée.
- Build reproductible : images de base, dépôt du repli, paquets Python et
  actions GitHub épinglés ; mises à jour proposées par Dependabot.
- Dépendances mises à jour, dont `express` 5.3.0, `divia-api` 3.0.4 et
  `gtfs-realtime-bindings` 2.2.0.

### Corrigé

- Validation des entrées de l'API : `limit` borné, arrêt étranger à la ligne
  refusé, erreurs renvoyées en JSON sans pile d'appels.
- Appels aux sources externes : délai maximal, mutualisation des appels
  simultanés, échec non retenté pendant quelques secondes.
- Heures de service décalées d'une à deux heures.
- Retards d'un arrêt partagé attribués à la mauvaise ligne.
- Affichage sur écran étroit, navigation au clavier et contrastes.
- Véhicules introuvables pour les tramways et les lianes dans une image
  construite sans tracés.

## [1.0.0] - 2026-11-12

Première version publiée : carte Leaflet d'une ligne à la fois (tracé, arrêts,
prochains passages, véhicules en temps réel), retards, stations de vélos en
libre-service, image Docker et déploiement par Compose.

[1.2.0]: https://github.com/tritrifix/linerelay/compare/v1.1.3...v1.2.0
[1.1.3]: https://github.com/tritrifix/linerelay/compare/v1.1.2...v1.1.3
[1.1.2]: https://github.com/tritrifix/linerelay/compare/v1.1.1...v1.1.2
[1.1.1]: https://github.com/tritrifix/linerelay/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/tritrifix/linerelay/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/tritrifix/linerelay/releases/tag/v1.0.0
