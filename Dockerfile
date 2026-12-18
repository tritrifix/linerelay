# syntax=docker/dockerfile:1
#
# LineRelay — image de production.
#
# Trois étages :
#   1. npmdeps  — dépendances npm de production uniquement
#   2. assets   — tracés GTFS (public/traces.json) + module Python du repli
#   3. runtime  — Node + Python, utilisateur non privilégié, rien d'autre
#
# L'étage « assets » a besoin du réseau au moment du build : il télécharge le
# GTFS statique et clone le module de repli. Pour construire sans réseau :
#   docker build --build-arg SKIP_TRACES=1 .
# (l'application fonctionne alors sans les polylignes des lignes)

# Images de base épinglées par empreinte : un même Dockerfile donne la même
# image, quel que soit le jour du build. Dependabot propose les mises à jour
# (.github/dependabot.yml).
ARG NODE_IMAGE=node:26-bookworm-slim@sha256:7aca44a7e957ff8170d0ea1fcfdc4c5828cd31927abd829007d4e5b668ad207e
ARG PYTHON_IMAGE=python:3.12-slim-bookworm@sha256:935c3c5b12357a7e10caa9c1e6ca5692344d97cf229832ef584be2cec9fc03df

# --------------------------------------------------------------------------- #
# 1. Dépendances npm                                                          #
# --------------------------------------------------------------------------- #
FROM ${NODE_IMAGE} AS npmdeps
WORKDIR /app
COPY package.json package-lock.json ./
COPY docker/prune-node-modules.mjs ./docker/
# `gtfs-realtime-bindings` déclare protobufjs-cli (et donc jsdoc, @babel,
# lodash, underscore…) en dépendance normale alors que seul le décodeur
# protobufjs sert à l'exécution : l'élagage retire cette chaîne d'outillage,
# soit environ 24 Mo sur 35.
RUN npm ci --omit=dev \
 && npm cache clean --force \
 && node docker/prune-node-modules.mjs . \
 && rm -rf docker

# --------------------------------------------------------------------------- #
# 2. Assets générés : tracés des lignes + module Python du repli              #
# --------------------------------------------------------------------------- #
FROM ${PYTHON_IMAGE} AS assets
WORKDIR /build

RUN apt-get update \
 && apt-get install -y --no-install-recommends git ca-certificates \
 && rm -rf /var/lib/apt/lists/*

# -- tracés des lignes (GTFS statique) -------------------------------------- #
COPY tools/build_traces.py tools/
ARG GTFS_STATIC_URL=""
ARG SKIP_TRACES=0
RUN mkdir -p public \
 && if [ "$SKIP_TRACES" = "1" ]; then \
      echo "SKIP_TRACES=1 — traces.json non généré" >&2; echo '{}' > public/traces.json; \
    else \
      GTFS_STATIC_URL="$GTFS_STATIC_URL" python3 tools/build_traces.py; \
    fi

# -- module Python du repli GTFS-RT ----------------------------------------- #
# Dépôt public tritrifix/scripts-divia : on ne garde que le paquet divia_api,
# le reste du dépôt n'est pas utilisé par LineRelay.
# FALLBACK_REF est un commit précis, et non une branche : le code Python
# embarqué dans l'image ne change que si cette ligne change. Pour le mettre à
# jour :  git ls-remote https://github.com/tritrifix/scripts-divia refs/heads/main
ARG FALLBACK_REPO=https://github.com/tritrifix/scripts-divia
ARG FALLBACK_REF=7d7016456a803d7e64a04c450d40a7b41e4b4482
RUN git init -q /tmp/scripts-divia \
 && git -C /tmp/scripts-divia fetch -q --depth 1 "$FALLBACK_REPO" "$FALLBACK_REF" \
 && git -C /tmp/scripts-divia checkout -q FETCH_HEAD \
 && mkdir -p /build/divia-scripts \
 && cp -r /tmp/scripts-divia/divia_api /build/divia-scripts/divia_api \
 && find /build/divia-scripts -name '__pycache__' -type d -prune -exec rm -rf {} + \
 && rm -rf /tmp/scripts-divia

# --------------------------------------------------------------------------- #
# 3. Image finale                                                             #
# --------------------------------------------------------------------------- #
FROM ${NODE_IMAGE} AS runtime

ENV NODE_ENV=production \
    PORT=3000 \
    PATH="/opt/venv/bin:$PATH" \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

# Python pour le repli horaires GTFS-RT, isolé dans un virtualenv (PEP 668).
COPY docker/requirements-fallback.txt /tmp/requirements-fallback.txt
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 python3-venv ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && python3 -m venv /opt/venv \
 && /opt/venv/bin/pip install --no-cache-dir -r /tmp/requirements-fallback.txt \
 && rm -f /tmp/requirements-fallback.txt

WORKDIR /app

COPY --from=npmdeps /app/node_modules ./node_modules
COPY package.json package-lock.json ./
COPY server.js fallback_gtfs.py ./
COPY public/index.html public/style.css public/app.js ./public/
COPY --from=assets /build/public/traces.json ./public/traces.json
COPY --from=assets /build/divia-scripts/ ./divia-scripts/

# L'image node fournit déjà l'utilisateur `node` (uid 1000). Les fichiers
# restent la propriété de root : l'application les lit mais ne peut pas les
# modifier, et on évite une couche de `chown` sur tout node_modules.
# Seul dossier inscriptible : le certificat autosigné (volume en Compose).
RUN mkdir certs && chown node:node certs

USER node

# Port par défaut de l'image, surchargeable au lancement :
#   docker run -e PORT=8080 -p 8080:8080 linerelay   (HTTPS ; -e HTTPS=0 pour HTTP)
# EXPOSE est purement déclaratif : il documente 3000 sans figer PORT.
EXPOSE 3000

# La sonde interroge l'application elle-même ; aucun outil externe requis.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "server.js", "--healthcheck"]

CMD ["node", "server.js"]
