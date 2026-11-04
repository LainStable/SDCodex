# backend — SDCodex Server Blueprint

## System Overview

`backend/` is the SDCodex server subsystem: a Flask + SQLAlchemy (SQLite) JSON API that backs the React frontend in `app/`. It owns the local model library (scan → identify → download), authentication (local passwords plus OIDC/SSO), the plugin runtime, the assistant/MCP tool registry, and the self-update / Docker rebuild machinery.

The package is split into exactly two boundaries:

| Entry | Role |
| --- | --- |
| [`run.py`](./run.py) | Process entry point and WSGI server bootstrap; also the admin-recovery CLI. |
| [`sdcodex/`](./sdcodex/EGM.md) | The `sdcodex` Python package: app factory, models, auth, API blueprint, library, plugins, assistant/MCP, updater, rebuilder. |

The frontend talks to the same-origin `/api` prefix. In development a Vite proxy forwards to the backend; in production the backend itself serves the built SPA from `/srv/frontend` (or `backend/sdcodex/static/`). Dependencies are pinned in [`requirements.txt`](./requirements.txt): Flask, Flask-SQLAlchemy, requests, docker, pyyaml, waitress.

## Local Interface & Invariants

### Interface — `run.py`
- `app = create_app()` — the module-level WSGI application, created at import time from `sdcodex.create_app`. [`run.py:app`]
- `list_users()` — prints every `User` row (`#id username admin=… provider=…`), or a bootstrap-mode notice when there are none. [`run.py:list_users`]
- `reset_admin(username: str, password: str)` — the recovery hatch: creates or resets a local admin account and sets its password hash. [`run.py:reset_admin`]
- CLI flags: `--list-users` and `--reset-admin <username> <new-password>`, dispatched from the `if __name__ == "__main__"` block. [`run.py:__main__`]

### Interface — the server bootstrap
- The host defaults to `0.0.0.0` (override with `HOST=127.0.0.1`); the port defaults to `5000` (override with `PORT`). [`run.py:__main__`]
- Waitress is the production server; the Flask dev server is only the `ImportError` fallback. [`run.py:__main__`]
- Waitress thread count is `max(8, min(128, SDCODEX_THREADS or 48))`. [`run.py:__main__`]
- Waitress connection limit is `max(64, min(2000, SDCODEX_CONNECTION_LIMIT or 256))`. [`run.py:__main__`]
- Waitress channel timeout is `max(30, SDCODEX_CHANNEL_TIMEOUT or 120)` seconds. [`run.py:__main__`]

### Invariants
- `run.py` inserts its own directory onto `sys.path` before importing `sdcodex`, so the package resolves without installation. [`run.py:sys.path.insert`]
- `reset_admin` refuses a password shorter than 8 characters and exits with status 1. [`run.py:reset_admin`]
- `reset_admin` writes only `auth.hash_password(password)` — the plaintext is never persisted — and commits the session. [`run.py:reset_admin`]
- `reset_admin` forces `auth_provider='local'`, `is_active=True`, and `is_admin=True` on the target row, so it always recovers a usable admin login. [`run.py:reset_admin`]
- `--reset-admin` with missing arguments prints the usage line and exits with status 2. [`run.py:__main__`]
- `list_users` and `reset_admin` both run inside `app.app_context()` so the SQLAlchemy session is bound. [`run.py:list_users`] [`run.py:reset_admin`]
- Every Waitress tuning value is clamped into its documented range, and a non-numeric environment value falls back to the default rather than failing the boot. [`run.py:__main__`]

### Side Effects
- `create_app()` runs at import time: it creates the SQLite data directory, creates/updates the schema, registers the `/api` blueprint, loads installed plugins, and starts the download manager and plugin-update probe threads. [`run.py:app`] [`sdcodex/__init__.py:create_app`]
- `list_users` reads the `users` table and prints to stdout. [`run.py:list_users`]
- `reset_admin` inserts or updates a `User` row and commits it. [`run.py:reset_admin`]
- The server binds a listening socket on `HOST:PORT` and serves until interrupted. [`run.py:__main__`]

## Subdirectories & System Boundaries

- **sdcodex**: [./sdcodex/EGM.md](./sdcodex/EGM.md) — the `sdcodex` Python package: Flask app factory, SQLAlchemy models, local auth + OIDC, the `/api` blueprint, the Civitai client, library scanning and downloading, the download/scan queue, the plugin runtime, the assistant/MCP tool registry, the git-based updater, and the Docker rebuild/swap machinery.

## Global Invariants

- The backend is the single source of truth for auth: the frontend's localStorage preview is only a fallback, and every `/api` route re-checks the session server-side. [`sdcodex/api_v1.py:_require_user`] [`sdcodex/auth.py:current_user`]
- Every `/api` route lives under the `api_v1` blueprint mounted at `/api`; no other blueprint is registered by the core. [`sdcodex/__init__.py:create_app`] [`sdcodex/api_v1.py:api_v1`]
- One `DownloadManager` exists per process, so the download/scan queue and its worker pool are shared by every caller. [`sdcodex/download_manager.py:DownloadManager.__new__]`
- One SQLite database file holds all state (`Setting`, `Download`, `PluginRepo`, `User`, `Session`, `OidcConfig`); the path comes from `DATABASE_URL` or `backend/data/sdcodex.db`. [`sdcodex/__init__.py:_database_path`]
- The core never writes the tracked `docker-compose.yml` at runtime: plugin volumes and env vars land in the git-ignored `.env` and `docker-compose.override.yml`. [`sdcodex/updater.py:apply_volume_config`]
- Plugin modules are imported under a private `_sdcodex_plugin_<id>` package, because the core shares one `sys.modules` and generic module names would silently collide. [`sdcodex/updater.py:load_plugins`]
- Civitai is reached through the globally rate-limited client, so every outbound call respects `MIN_INTERVAL` and the 429 cooldown. [`sdcodex/api.py:_get`] [`sdcodex/api.py:rate_limit_wait`]
- Destructive agent actions are gated by explicit confirmation in the chat surface; the MCP transport invokes them with `confirmed=True`. [`sdcodex/assistant.py:tool_is_destructive`] [`sdcodex/mcp.py:handle_message`]

## Global Side Effects

- **Database (SQLite)**: all settings, users, sessions, OIDC providers, library rows, and plugin-repo records are read and written here. [`sdcodex/__init__.py:create_app`] [`sdcodex/models.py:Setting`]
- **Filesystem**: model files, preview images, and `.metadata.json` / `.cm-info.json` sidecars are written into the configured model directories; plugin files are cloned into the plugins directory; `.env`, `docker-compose.override.yml`, `plugin-requirements.txt`, `.rebuild-required`, and `.rebuild.log` are written in the repo root. [`sdcodex/downloader.py:download_model`] [`sdcodex/updater.py:install_plugin`] [`sdcodex/updater.py:apply_volume_config`] [`sdcodex/rebuilder.py:mark_rebuild`]
- **Network**: Civitai model/image/tag lookups, GitHub catalogue and repository access, OIDC provider discovery/token/userinfo calls, and the assistant's OpenAI-compatible chat-completions endpoint. [`sdcodex/api.py:_get`] [`sdcodex/updater.py:_fetch_hub_catalog`] [`sdcodex/oidc.py:handle_callback`] [`sdcodex/assistant.py:_chat_completion`]
- **Subprocess**: `git` invocations for core/plugin updates, `pip install` for plugin requirements, and the `python -m sdcodex.swap_helper` container entrypoint. [`sdcodex/updater.py:_git`] [`sdcodex/updater.py:install_plugin`] [`sdcodex/rebuilder.py:_rebuild_container`]
- **Docker**: image builds, container create/start/stop/remove/rename, and network attach during a self-rebuild. [`sdcodex/rebuilder.py:_rebuild_container`] [`sdcodex/swap_helper.py:main`]
- **Background threads**: the download/scan worker pool, the dedicated scan worker, the plugin-update probe, and the library-update refresh all run as daemon threads inside the server process. [`sdcodex/download_manager.py:DownloadManager.ensure_workers`] [`sdcodex/updater.py:start_plugin_probe`] [`sdcodex/api_v1.py:_schedule_library_updates`]

## System Verification

- Run: `<test-command>`

> This repository has no backend test runner. The manual smoke paths are:
>
> - Start the server: `python3 run.py` from `backend/`, then `GET http://127.0.0.1:5000/api/health`.
> - Import-only check: `python3 -c "import sdcodex; sdcodex.create_app()"`.
> - Admin recovery: `python3 run.py --reset-admin <username> <new-password>` and `python3 run.py --list-users`.
> - Optional linters, if the environment provides them: `python3 -m pyflakes sdcodex` or `python3 -m compileall -q sdcodex`.
