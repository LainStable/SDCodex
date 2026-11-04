# SDCodex Blueprint

## System Overview

SDCodex is a self-hosted workstation for managing Stable Diffusion models,
checkpoints and LoRAs. It runs as a single container: a Flask backend serves a
JSON API at `/api`, a React frontend is served from the same origin, and an
optional plugin system adds capabilities that are installed at runtime from a
separate Plugin Hub repository.

The tree splits into three independently deployable subsystems, each with its
own contract document:

| Subsystem | Role |
| --- | --- |
| [`app/`](./app/EGM.md) | React 19 + TypeScript frontend (Vite 8, Tailwind 3). The operator interface: model explorer, library, queue, plugin hub and settings. |
| [`backend/`](./backend/EGM.md) | Flask + SQLAlchemy (SQLite) JSON API. Owns authentication, the model library, the download/scan queue, the plugin runtime and the self-update path. |
| [`plugins/`](./plugins/EGM.md) | Five independently versioned plugin packages, each its own Git repository, each mounted or cloned into the container at install time. |

The repository root itself holds the deployment machinery — the launcher, the
container entrypoint, and the Compose files — rather than application code.

## Local Interface & Invariants

The root has two direct source files: `start.sh`, the developer launcher, and
`entrypoint.sh`, the container entrypoint.

### Interface — `start.sh`

- `--no-install` skips `pip install -r backend/requirements.txt` and
  `npm install`. [`start.sh:--no-install`]
- `--backend-only` and `--frontend-only` restrict the launcher to one side;
  `ONLY` is a single value, so the last flag passed wins.
  [`start.sh:--backend-only`] [`start.sh:--frontend-only`]
- `need` checks for `python3`, `node` and `npm` on `PATH` before launching and
  aborts if any is missing. [`start.sh:need`]
- `cleanup` traps `INT TERM EXIT` and kills the Vite, backend and sleep PIDs,
  so both sides are torn down together. [`start.sh:cleanup`]
- The backend is polled at `http://127.0.0.1:5000/api/health` for readiness,
  at most thirty one-second iterations, then the script exits 1 with a
  `backend.log` hint. [`start.sh:http://127.0.0.1:5000/api/health`]
- The backend listens on `SDCODEX_HOST` (default `0.0.0.0`) port 5000.
  [`start.sh:SDCODEX_HOST`]
- Vite is invoked as `./node_modules/.bin/vite --host 0.0.0.0 --port 5173`
  rather than through `npm run dev`. [`start.sh:./node_modules/.bin/vite`]

### Interface — `entrypoint.sh`

- `PUID` and `PGID` select the runtime UID and GID; the user and group are
  created with those ids. [`entrypoint.sh:PUID`] [`entrypoint.sh:PGID`]
- `DOCKER_SOCK` names the socket path (default `/var/run/docker.sock`) and
  `DOCKER_GID` overrides the socket group id.
  [`entrypoint.sh:DOCKER_SOCK`] [`entrypoint.sh:DOCKER_GID`]
- `exec "$@"` honours an explicit command — for example
  `python -m sdcodex.swap_helper` — instead of booting the app.
  [`entrypoint.sh:exec "$@"`]
- The default launch path is
  `su sdcodex -s /bin/bash -c 'cd /app && exec python backend/run.py'`.
  [`entrypoint.sh:su sdcodex -s /bin/bash -c 'cd /app && exec python backend/run.py'`]

### Invariants

- The backend always runs on port 5000.
  [`start.sh:HOST="${SDCODEX_HOST:-0.0.0.0}" PORT=5000`]
- Backend readiness is defined by `/api/health` returning success.
  [`start.sh:http://127.0.0.1:5000/api/health`]
- `exec` is required when starting the backend so that `$!` is the real Python
  PID written to `backend.pid`.
  [`start.sh:exec env HOST=... run.py >backend/backend.log 2>&1 &`]
- Vite must be run directly, because `npm` swallows `SIGINT` and orphans the
  Vite process. [`start.sh:exec ./node_modules/.bin/vite ...`]
- The launcher parks on `sleep infinity` rather than plain `wait`, because
  `wait` on reparented grandchildren returns immediately.
  [`start.sh:sleep infinity &`]
- `python3`, `node` and `npm` must be on `PATH`.
  [`start.sh:need python3 / need node / need npm`]
- The backend virtualenv is expected at `backend/.venv` and is created when
  `$VENV/bin/python` is not executable.
  [`start.sh:$BACKEND/.venv`]
- Stray backends from a previous run of this checkout are reaped before
  start. [`start.sh:pkill -f "$BACKEND/.venv/bin/python run.py"`]
- These runtime directories must exist before the backend starts:
  `/data/db`, `/app/plugins`, `/app/db`, `/models`, `/downloads`, `/plugins`,
  `/rembg_output`. [`entrypoint.sh:mkdir -p ...`]
- The ownership fix over `/app`, `/data`, `/models`, `/downloads`, `/plugins`
  and `/rembg_output` is strictly non-recursive; only the small state
  directories `/data/db`, `/data/config`, `/data/tasks`, `/app/db` and
  `/app/plugins` get a recursive `chown -R`.
  [`entrypoint.sh:for p in /app /data /models /downloads /plugins /rembg_output`]
- The socket group is adjusted only when the path is an existing socket; a
  failure prints a warning and disables self-update rather than aborting.
  [`entrypoint.sh:if [ -S "$DOCKER_SOCK" ]`]
- The backend is always launched from `/app` with the relative path
  `backend/run.py`. [`entrypoint.sh:cd /app`]
- A non-login shell is required for the `su` launch, because a login shell
  changes directory to `/home/sdcodex` and breaks the relative path.
  [`entrypoint.sh:su sdcodex -s /bin/bash ...`]

### Side Effects

- `python3 -m venv "$VENV"` creates `backend/.venv` on disk.
  [`start.sh:python3 -m venv "$VENV"`]
- The launcher installs backend Python dependencies and, when
  `app/node_modules` is missing, the frontend dependencies.
  [`start.sh:$VENV/bin/pip install -q -r $BACKEND/requirements.txt`]
  [`start.sh:(cd "$APP" && npm install)`]
- The backend is started and `backend/backend.log` is written or truncated; the
  backend PID is written to `backend/backend.pid`.
  [`start.sh:exec env HOST=... run.py >$BACKEND/backend.log 2>&1 &`]
  [`start.sh:echo $! >"$BACKEND/backend.pid"`]
- Vite is started bound to `0.0.0.0:5173` and its PID written to
  `app/.vite.pid`. [`start.sh:exec ./node_modules/.bin/vite --host 0.0.0.0 --port 5173 &`]
- The entrypoint creates the runtime directories, the group and the user, and
  changes ownership of the runtime and state directories.
  [`entrypoint.sh:mkdir -p ...`] [`entrypoint.sh:groupadd -g "${PGID}" sdcodex`]
  [`entrypoint.sh:useradd -u "${PUID}" -g "${PGID}" -o -m -s /bin/bash sdcodex`]
- The entrypoint mutates the UID, GID and supplementary group membership, and
  may create a `docker` group matching the mounted socket GID.
  [`entrypoint.sh:usermod -u ... / usermod -aG "$sock_group" sdcodex`]
  [`entrypoint.sh:groupadd -g "$sock_gid" docker`]
- The entrypoint replaces the shell with the backend server process.
  [`entrypoint.sh:exec python backend/run.py / exec su sdcodex ...`]

### Deployment interface — Compose and Dockerfile

- The core Compose file maps `${SDCODEX_PORT:-${PORT:-5000}}:5000`, fixes
  `DATABASE_URL` to `sqlite:////data/db/sdcodex.db` and `PLUGINS_DIR` to
  `/app/plugins`, and mounts `${DB:-./db}` at `/data/db` and
  `${MODELS:-./models}` at `/models`.
  [`docker-compose.yml:${SDCODEX_PORT:-${PORT:-5000}}:5000`]
  [`docker-compose.yml:DATABASE_URL`] [`docker-compose.yml:PLUGINS_DIR`]
  [`docker-compose.yml:${DB:-./db}`]
- The core Compose file uses `container_name: sdcodex` and
  `image: sdcodex:latest`, so the dev stack must override both.
  [`docker-compose.yml:container_name: sdcodex`] [`docker-compose.yml:image: sdcodex:latest`]
- The dev override uses project and container name `sdcodex-dev` and image
  `sdcodex:dev`. [`docker-compose.dev.yml:name: sdcodex-dev`]
  [`docker-compose.dev.yml:image: sdcodex:dev`]
- The repository is mounted read-write at `/app` so in-UI `git pull` of core
  and plugins works. [`docker-compose.yml:- ./:/app`]
- The Docker socket is mounted, which is what enables in-container
  self-replace updates. [`docker-compose.yml:- /var/run/docker.sock:/var/run/docker.sock`]
- The frontend build output lives at `/srv/frontend`, outside `/app`, because
  the repository mount would otherwise mask it.
  [`Dockerfile:COPY --from=frontend /build/app/dist /srv/frontend`]
- Every plugin `requirements.txt` is installed at image build time.
  [`Dockerfile:for r in ./plugins.build/*/requirements.txt`]
- The core Compose file stays core-only; plugin mounts and environment are
  appended to the override file between the
  `--- PLUGIN VOLUMES START ---` and `--- PLUGIN ENV START ---` markers.
  [`docker-compose.override.yml:--- PLUGIN VOLUMES START --- / --- PLUGIN ENV START ---`]
- The container health check is `/api/health`, polled every 30 s with a 5 s
  timeout, 3 retries and a 60 s start period.
  [`docker-compose.yml:test: ... urlopen('http://127.0.0.1:5000/api/health', timeout=5)`]

## Subdirectories & System Boundaries

- [`app/`](./app/EGM.md) — The frontend. React 19 + TypeScript 6, built by
  Vite 8 and styled by Tailwind 3 against the `DESIGN.md` token set. It owns
  the model explorer, the local library, the download queue view, the Plugin
  Hub and the settings surface, and it holds the twelve `--c-*` theme tokens
  every other package depends on. In development a Vite proxy forwards
  `/api` and the plugin namespaces to the backend on `127.0.0.1:5000` and the
  Civitai calls to `civitai.com`.
- [`backend/`](./backend/EGM.md) — The server. A Flask app factory builds the
  `/api` blueprint over a SQLite database, mounts the security headers, loads
  the installed plugins and starts the download manager and the plugin-update
  probe. `run.py` is the process entry point and also the admin-recovery CLI.
- [`plugins/`](./plugins/EGM.md) — Five independent plugin repositories:
  ComfyCaption, Gallery, GalleryDL, RemBG and sdcodex-airenamer. Each is
  discovered through its `plugin.json` manifest and registers Flask
  blueprints on the host app. Three of them ship their own copy of the
  FolderFrame browser UI, so they do not depend on the Gallery plugin being
  installed.

## Global Invariants

- The backend is the single source of truth for authentication. Every `/api`
  route re-checks the session server-side; the frontend's local session is a
  preview that the backend overrides once it is reachable.
  [`backend/sdcodex/api_v1.py:_require_user`]
- One SQLite database file holds all state — settings, users, sessions, OIDC
  providers, library rows and plugin-repo records — at `DATABASE_URL` or
  `backend/data/sdcodex.db`. [`backend/sdcodex/__init__.py:_database_path`]
- One `DownloadManager` exists per process, so the download and scan queue and
  its worker pool are shared by every caller.
  [`backend/sdcodex/download_manager.py:DownloadManager.__new__`]
- The core never writes the tracked `docker-compose.yml` at runtime; plugin
  volumes and environment variables land in the git-ignored `.env` and
  `docker-compose.override.yml`.
  [`backend/sdcodex/updater.py:apply_volume_config`]
- Plugin modules are imported under a private `_sdcodex_plugin_<id>` package
  because the core shares one `sys.modules` and a generic module name would
  make one plugin silently reuse another's module and never register its
  blueprint. [`backend/sdcodex/updater.py:load_plugins`]
- Every outbound Civitai call goes through the globally rate-limited client,
  so all calls respect `MIN_INTERVAL` and the 429 cooldown.
  [`backend/sdcodex/api.py:_get`] [`backend/sdcodex/api.py:rate_limit_wait`]
- Destructive agent actions are gated by explicit confirmation in the chat
  surface; the MCP transport invokes them with `confirmed=True`.
  [`backend/sdcodex/assistant.py:tool_is_destructive`]
  [`backend/sdcodex/mcp.py:handle_message`]
- The dev stack must use project and container name `sdcodex-dev` and image
  `sdcodex:dev`, because the plain Compose file claims the deployment's
  container name and image tag.
  [`docker-compose.dev.yml:name: sdcodex-dev`]
  [`docker-compose.dev.yml:image: sdcodex:dev`]
- No plugin in this repository ships a test runner; the verification command
  is the placeholder `<test-command>`. [`plugins/EGM.md`]

## Global Side Effects

- **Filesystem**: model files, preview images and `.metadata.json` /
  `.cm-info.json` sidecars are written into the configured model directories;
  plugin files are cloned into the plugins directory; `.env`,
  `docker-compose.override.yml`, `plugin-requirements.txt`,
  `.rebuild-required` and `.rebuild.log` are written in the repository root.
  [`backend/sdcodex/downloader.py:download_model`]
  [`backend/sdcodex/updater.py:install_plugin`]
  [`backend/sdcodex/rebuilder.py:mark_rebuild`]
- **Network**: Civitai model, image and tag lookups; GitHub catalogue and
  repository access; OIDC discovery, token and userinfo calls; and the
  assistant's OpenAI-compatible chat-completions endpoint.
  [`backend/sdcodex/api.py:_get`] [`backend/sdcodex/updater.py:_fetch_hub_catalog`]
  [`backend/sdcodex/oidc.py:handle_callback`] [`backend/sdcodex/assistant.py:_chat_completion`]
- **Subprocess**: git invocations for core and plugin updates, `pip install`
  for plugin requirements, and the `python -m sdcodex.swap_helper` container
  entrypoint. [`backend/sdcodex/updater.py:_git`]
  [`backend/sdcodex/updater.py:install_plugin`]
  [`backend/sdcodex/rebuilder.py:_rebuild_container`]
- **Docker**: image builds and container create, start, stop, remove, rename
  and network attach during a self-rebuild.
  [`backend/sdcodex/rebuilder.py:_rebuild_container`]
  [`backend/sdcodex/swap_helper.py:main`]
- **Background threads**: the download and scan worker pool, the dedicated scan
  worker, the plugin-update probe and the library-update refresh all run as
  daemon threads inside the server process.
  [`backend/sdcodex/download_manager.py:DownloadManager.ensure_workers`]
  [`backend/sdcodex/updater.py:start_plugin_probe`]
  [`backend/sdcodex/api_v1.py:_schedule_library_updates`]
- **Shared media volume**: Gallery, ComfyCaption and AI Renamer all read the
  same mounted downloads volume, so a Gallery optimize or convert rewrites
  the files that the renamer and the downloader also traverse.
  [`plugins/EGM.md`]

## System Verification

- Run: `npm --prefix app run build` (the frontend type-check and build) and
  `npm --prefix app run lint` (oxlint). The backend has no test runner, and
  four of the five plugins have none either, so their verification command is
  the placeholder `<test-command>`. The exception is `sdcodex-airenamer`,
  which ships a pytest suite: `python3 -m pytest plugins/sdcodex-airenamer/tests/`.
- The self-rebuild and the blue-green container swap are verified manually
  against the deployed environment; they need a live Docker daemon and mutate
  containers, so they are out of scope for an automated suite.
- The browser rendering of the sidebar hover-expand, the radial fan and the
  responsive grids is likewise verified manually.
