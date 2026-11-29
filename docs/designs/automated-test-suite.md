# Automated Test Suite for SDCodex

*   **Author:** nakedlittlezombie
*   **Status:** Draft (Revised)
*   **Date:** 2026-11-03
*   **Last Updated:** 2026-11-29

--------------------------------------------------------------------------------

## Glossary

*   **core checkout:** The active development repository (`SDCodex/`) containing `backend/`, `app/`, `plugins/`, and `run_tests.sh`.
*   **test deployment (`testing/`):** The separate, deployed Docker Compose instance and its directory. Protected by `AGENTS.md`: never modified, stopped, rebuilt, or targeted by tests.
*   **backend suite:** The Python `pytest` suite under `backend/tests/` (covering Flask handlers, `rebuilder.py` logic, Compose split, and plugin page links).
*   **frontend suite:** The TypeScript `vitest` suite under `app/src/**/*.test.ts`.

--------------------------------------------------------------------------------

## Overview

This design adds an automated test suite to the SDCodex core checkout: a Python `pytest` backend suite that executes the Flask application in-process and asserts on HTTP handlers, `rebuilder.py` pure/parameterized logic, Compose override integrity, and plugin page routing; plus a TypeScript `vitest` frontend suite covering pure helper functions (`categories.ts`, `scan.ts`, `backend.ts`).

The suite runs from a single command (`bash run_tests.sh`), completes in under 15 seconds locally, requires no Docker daemon, no browser, and no network access, and leaves the `testing/` deployment untouched.

## The Problem

SDCodex's core (`backend/` and `app/`) has no automated test runner: `app/package.json` defines `dev`, `build`, `lint`, and `preview` with no `test` script, and `backend/requirements.txt` carries runtime dependencies only. (One plugin, `plugins/sdcodex-airenamer`, ships a 11-test `unittest` suite at `plugins/sdcodex-airenamer/tests/test_plugin_backend.py`, which establishes the `pytest`-compatible precedent; the core and other plugins have none.)

Because core logic has no automated assertions, regressions have surfaced only in manual deployments:

1.  **Rebuild & port precedence:** While the earlier `me.stop()` self-kill flaw was resolved by delegating the container swap to `backend/sdcodex/swap_helper.py`, the non-Docker logic that feeds it — `_resolve_ports()` (four-tier host-port precedence) and `_interp()` (innermost-first Compose variable interpolation, where a single-pass regex previously left a stray `}` and broke rebuild port mappings) — is pinned only by prose in `MEMORY.md`, not by assertions.
2.  **Compose override split:** `docker-compose.yml` must remain untouched while `docker-compose.override.yml` holds plugin-owned volume and environment blocks under `# --- PLUGIN VOLUMES START ---` / `# --- PLUGIN ENV START ---` markers (`updater.py:1047–1048`). Nothing verifies that contract automatically.
3.  **Plugin page routing:** Plugin pages are embedded as iframes at `/api/plugins/<plugin-id>/page/<page-slug>`. A relative link such as `tasks.html` resolves as an invalid slug and renders a missing-page screen instead of raising an error (`api_v1.py:2157–2164`).
4.  **Frontend pure helpers:** Mapping helpers (`categories.ts`, `scan.ts`, `backend.ts`) and icon alias resolution (`fanIcon.tsx` in the project record) can silently misclassify models or fall back incorrectly without an automated check.

## Goals

*   Provide one command (`bash run_tests.sh`) at the core checkout root that runs all backend, static, and frontend tests, completes in `< 15 s` locally, and exits with the first non-zero status in run order if any stage fails.
*   Execute `_interp()` and `_resolve_ports()` as parameterized assertions, including all four precedence tiers and all nine documented port scenarios.
*   Pin the Compose override split and plugin page routing contract so regressions fail in CI before release.
*   Leave the `testing/` test deployment (its directory, container, and image) byte-identical and untouched.
*   Enforce the suite automatically in CI on push/PR to `main` and before release.

## Non-Goals

*   Not a rewrite of `backend/sdcodex/` or `app/src/`. Existing seams (`create_app(db_path)`, `_resolve_ports(...)`, `_interp(value, env)`) are used as-is; at most one minimal pure helper export (`resolveIcon` in `app/src/components/fanIcon.tsx`) is permitted if `fanIcon` unit tests are included rather than deferred to manual checks.
*   Not a Docker-based integration environment. No live daemon is contacted; blue-green container swaps (`_rebuild_container()`, `swap_helper.py`) remain manual checks.
*   Not a browser-based end-to-end suite (Playwright/Selenium).
*   Not a performance benchmarking suite.
*   Not a coverage-percentage gate on the first release (`pytest-cov` is omitted from release 1).
*   Not test suites inside the independent plugin repositories; only a static link/manifest check over installed `plugins/<id>/pages/` is included in core.

## Critical User Journeys (CUJs)

### CUJ 1: Run the whole suite before pushing a core change

*   **Given**: A developer has modified `backend/sdcodex/` or `app/src/` in the core checkout, with Python 3.11+ and Node 20+ available.
*   **When**: They run `bash run_tests.sh` from the core checkout root.
*   **Then**: Backend (`pytest`) and frontend (`npm test` / `vitest`) stages both execute and report a combined summary (including the tested Git `HEAD` and dirty state). Any failure names the failing test and assertion, and the script exits non-zero.

### CUJ 2: Change port precedence and verify all nine scenarios

*   **Given**: A developer edits `_resolve_ports()` in `backend/sdcodex/rebuilder.py`.
*   **When**: They run the backend suite.
*   **Then**: All nine documented port scenarios and the structural invariant execute as assertions, reporting which scenario or tier regressed.

### CUJ 3: Verify the Compose override split

*   **Given**: A `docker-compose.override.yml` exists (or is generated via `updater.apply_volume_config` in a temporary directory).
*   **When**: The backend suite runs `test_compose_split.py`.
*   **Then**: The suite asserts that `docker-compose.yml` is clean against `HEAD`, the override parses as valid YAML, and plugin-tagged lines (`# [<plugin-id>]`) appear only within the marker-bounded regions.

### CUJ 4: Catch a broken plugin page link before it ships

*   **Given**: Installed plugins exist under `plugins/<id>/pages/` (otherwise the test skips loudly).
*   **When**: The backend suite runs `test_plugin_page_links.py`.
*   **Then**: Every internal `href`/`src` page reference is validated against `api_v1._PAGE_RE` (`/api/plugins/<plugin-id>/page/<page-slug>` with optional `?query` / `#fragment`), and `plugin.json` `nav_items[].page` entries are verified against `.html` files on disk.

### CUJ 5: Verify the test deployment is untouched

*   **Given**: The `testing/` deployment is running or present on the same host.
*   **When**: `bash run_tests.sh` runs in the core checkout.
*   **Then**: All writes stay within pytest `tmp_path` (via `SDCODEX_ROOT`, `PLUGINS_DIR`, `DATABASE_URL`, and `SECRET_KEY`); `DOCKER_HOST` is set to an invalid socket and `docker` CLI invocations are blocked; `testing/` is never read or modified.

--------------------------------------------------------------------------------

## Open Questions

*   **Language:** **Resolved** — Python (`pytest`) for backend/static checks and TypeScript (`vitest`) for frontend helpers, unified under `run_tests.sh`.
*   **Docker stubbing depth:** **Resolved** — `_resolve_ports()` and `_interp()` require no Docker client at all; `_docker_client()` (used only on the app-side rebuild thread, while `swap_helper.py:63` builds its own client) is not needed by the unit suite.
*   **Frontend runner:** **Resolved** — **Vitest** (`3.1.1`), matching the Vite 8 + TypeScript toolchain. `tsconfig.app.json` excludes `src/**/*.test.ts` so `npm run build` (`tsc -b && vite build`) is unaffected.
*   **Plugin coverage:** **Resolved** — Plugin repos keep their own release cycles; core runs only a static page-link and manifest check when plugins are installed.
*   **CI trigger:** **Resolved** — Run `bash run_tests.sh` on every push and pull request to `main` via `.github/workflows/test.yml`, and as a prerequisite in the release workflow.

--------------------------------------------------------------------------------

## Proposed Architecture

### Where the suite lives

The suite lives inside the **core checkout** (`run_tests.sh`, `backend/tests/`, `backend/conftest.py`, `backend/requirements-test.txt`, `app/src/**/*.test.ts`, `app/vitest.config.ts`). Placing tests in core:

1.  Satisfies `AGENTS.md` ("All work stays inside this checkout" and "test environment — including its Docker container and image — must remain untouched").
2.  Binds tests directly to the Git revision being edited and tested in CI, eliminating cross-checkout drift (`testing/` is an independent deployment checkout).
3.  Requires no cross-tree `sys.path` or `vite.config` filesystem hacks.

### Two runners, one entry point

`run_tests.sh` runs two sequential stages and prints a combined summary (including `git rev-parse --short HEAD` and dirty status):

```text
  run_tests.sh
       |
  +----+----+
  |         |
pytest    vitest
(backend  (frontend
+ static)  helpers)
  |         |
  +----+----+
       |
  first non-zero exit (if any)
```

Stage 1 (`pytest` from `backend/`) executes all backend unit, HTTP, Compose-split, and plugin-link tests. Stage 2 (`npm test` from `app/`, invoking `vitest run`) executes frontend unit tests. `run_tests.sh` does not `set -e` around stage calls so both stages always run and report; it exits with the first non-zero status in run order.

### The backend suite: real app, isolated seams

`create_app(db_path: str | None = None)` (`backend/sdcodex/__init__.py:120`) is **not** side-effect-free on its own:

*   `SQLALCHEMY_DATABASE_URI` (`__init__.py:134–136`) unconditionally prefers `DATABASE_URL` over `db_path`, while `db_path` still steers where `.secret_key` is written (`__init__.py:122–125`).
*   `load_plugins(app)` (`__init__.py:232`) loads plugins from `PLUGINS_DIR` / `SDCODEX_ROOT`.
*   `start_plugin_probe()` (`__init__.py:236`) spawns a background thread running `git ls-remote` via `updater._git()`.
*   `rebuilder._rlog()` (`rebuilder.py:305–312`) appends to `<root_dir()>/.rebuild.log`.

To guarantee zero writes to the core checkout and zero network/plugin side effects:

*   An `env` fixture (applied before `app`) creates a `tmp_path` directory and sets `SDCODEX_ROOT`, `PLUGINS_DIR` (empty temp dir), `DATABASE_URL=sqlite:///<same_db_file>`, `SECRET_KEY`, and `DOCKER_HOST=unix:///nonexistent`.
*   The `app` fixture passes the identical `db_file` to `create_app(db_path=str(db_file))`, monkeypatches `updater.start_plugin_probe` to a no-op, and yields `(app, app.test_client())` (sharing one client per test so session cookies persist).
*   A `no_network` autouse fixture uses `pytest-socket` (`--disable-socket --allow-hosts=127.0.0.1,::1`) and patches `requests.Session.request` (which intercepts `requests.get` via `requests.api.request`) and `updater._git` / `subprocess.run` for `git` or `docker` commands.

#### `_interp(value, env)` specification

`rebuilder._interp(value: str, env: dict[str, str]) -> str` (`rebuilder.py:127–149`) loops up to **10 passes** resolving `${VAR:-default}`, `${VAR}`, and bare `$VAR`:

*   Plain strings pass through unchanged.
*   `${VAR}` resolves from `env` or `""` if undefined.
*   `${A:-${B:-5000}}` resolves innermost-first (`5000` when both unset; `A` when `A` is set), leaving no stray `}`.
*   `$VAR` bare syntax resolves from `env`.
*   Variable names exclude `$`, `{`, `}`, `:` (`[^${}:]+`): `${A$B}` is not substituted, whereas in `${A${B}}` the inner `${B}` substitutes first.
*   Reference cycles (`A=${B}`, `B=${A}`) terminate after 10 passes without infinite looping.

#### `_resolve_ports(...)` specification: 4 tiers and 9 scenarios

`rebuilder._resolve_ports(port_specs, live_port, startup_env, file_env, env_mtime=None, started_at=None)` (`rebuilder.py:608–652`) implements four precedence tiers:

1.  **Tier 1:** Compose-derived `wanted` (discarding `live_port`) *only* when `compose_port is not None`, `file_port != startup_port` (both non-None), and `env_mtime > started_at`.
2.  **Tier 2:** `live_port` (preserving the running container's host port).
3.  **Tier 3:** `compose_port` (when `live_port is None` and `compose_port is not None`).
4.  **Tier 4:** `5000` default.

All `port_specs` inputs are **post-`_interp`** strings (e.g. `["5000:5000"]`):

| # | Scenario | `port_specs` | `live_port` | `startup_env` | `file_env` | `env_mtime` / `started_at` | Expected `5000/tcp` |
|---|---|---|---|---|---|---|---|
| 1 | Post-start `.env` edit | `["8080:5000"]` | `5000` | `{"PORT": "5000"}` | `{"PORT": "8080"}` | `200 > 100` | `8080` |
| 2 | Stale `.env` shell run | `["5000:5000"]` | `7000` | `{"PORT": "5000"}` | `{"PORT": "5000"}` | `50 < 100` | `7000` |
| 3 | Consistent custom port | `["7000:5000"]` | `7000` | `{"PORT": "7000"}` | `{"PORT": "7000"}` | `50 < 100` | `7000` |
| 4 | Default (no live, no spec) | `[]` | `None` | `{}` | `{}` | `None / None` | `5000` |
| 5 | Manual `docker run -p` | `[]` | `9000` | `{}` | `{}` | `None / None` | `9000` |
| 6 | Missing `.env` (`file_env={}`) | `["5000:5000"]` | `7000` | `{"PORT": "7000"}` | `{}` | `None / 100` | `7000` |
| 7 | Garbage `port_specs` (`_port_map` fails) | `["bad:spec:x"]` | `7000` | `{}` | `{}` | `None / None` | `7000` |
| 8 | Missing self-lookup (`live_port=None`) | `["6000:5000"]` | `None` | `{}` | `{}` | `None / None` | `6000` |
| 9 | Port-preserving plugin rewrite | `["7000:5000"]` | `7000` | `{"PORT": "7000"}` | `{"PORT": "7000"}` | `200 > 100` | `7000` |

**Structural invariants:** The returned dict always contains `"5000/tcp"`, and `live_port` is preserved on every path *except* the affirmative post-start `.env` edit branch (including when `.env` is affirmatively edited back to `5000` while `live_port` is `5001`).

### The frontend suite: pure functions only, no DOM

Targets are pure exported functions in `app/src/`:

*   `lib/categories.ts`: Civitai API type → folder category mapping (`TextualInversion` → `Embedding`, etc.), pass-through for folder categories, `Other` fallback, and accent color lookup.
*   `lib/scan.ts`: `baseModelFromPath(path)` (pure path-token matcher) and `baseModelFromMetadata(meta)` (safetensors `__metadata__` key matcher). Note: `resolveRecordBaseModel` orchestration is `async` and bound to IndexedDB / `FileSystemDirectoryHandle`, so it is out of scope.
*   `lib/backend.ts`: `fetch`-stubbed health probe, `backend unreachable` error propagation, and negative probe caching (`NEGATIVE_TTL_MS = 2_000`).
*   `components/fanIcon.tsx`: Either extract and export pure `resolveIcon(icon, name)` (1-file minimal seam) or verify via manual checks.

### Static checks: Compose split and plugin page links

*   **Compose split (`test_compose_split.py`):** Imports `VOL_START`, `ENV_START`, and `OVERRIDE_SKELETON` from `updater`. Checks `git diff --quiet -- docker-compose.yml` (or skips if intentionally dirty), skips loudly if `docker-compose.override.yml` is absent on a fresh clone (while also testing `apply_volume_config` on a `tmp_path` copy), parses the full override as valid YAML, and verifies `# [<plugin-id>]` lines appear only between `VOL_START`/`ENV_START` and the following `    environment:` / EOF boundary.
*   **Plugin page links (`test_plugin_page_links.py`):** Walks installed plugins under `plugins/<id>/pages/` (skipping loudly via `pytest.skip` if `plugins/` contains only `.gitkeep`), parses HTML with `html.parser` checking `href` and `src` against `api_v1._PAGE_RE` (`/api/plugins/<plugin-id>/page/<page-slug>`, allowing `?query` and `#fragment`), and verifies `plugin.json` `nav_items[].page` entries exist as `.html` files.

## Alternatives Considered

*   **Alternative A: Disposable Docker Compose integration project.** Running a throwaway `sdcodex-test` Compose project with randomized ports/volumes would exercise `swap_helper.py` end-to-end, but adds daemon startup latency (`> 30 s` per run) and CI runner complexity. Deferred as a future smoke test.
*   **Alternative B: Placing the suite in the `testing/` checkout.** Rejected because `AGENTS.md` forbids modifying `testing/`, `testing/` is at an independent Git revision (risking false-green tests against stale code), and adding `.test.ts` + `devDependencies` to `testing/app/` would interfere with `testing/Dockerfile`'s `npm ci` and `tsc -b`.
*   **Alternative C: Refactoring `rebuilder.py` (686 lines) before adding tests.** Rejected because refactoring complex I/O and state logic without existing regression tests risks introducing new bugs.
*   **Alternative D: Headless browser E2E suite (Playwright).** Deferred; pure-function and Flask `test_client()` tests cover the highest-risk logic in `< 15 s` without browser binaries.
*   **Alternative E: Single Python suite testing frontend by proxy.** Rejected because it cannot type-check or execute the shipped TypeScript modules.

## Non-Functional Requirements

### Security and privacy

*   All database, secret-key, and log writes are redirected to pytest `tmp_path` via `DATABASE_URL`, `SECRET_KEY`, `SDCODEX_ROOT`, and `PLUGINS_DIR`.
*   No fixture may read `.env` or production SQLite files; test tokens use hardcoded obviously-fake constants (e.g. `"fake-token-for-test"`).
*   `pytest-socket` blocks all outbound network connections while permitting `127.0.0.1` / `::1` for Flask's `test_client()`.

### Runtime and cost

*   Total local runtime for `bash run_tests.sh` target: **`< 15 s`** (`pytest` + `vitest run`).
*   Zero network calls; zero Docker daemon calls.

## Risks & Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| `create_app()` loads live plugins or spawns `git ls-remote` probe thread | Network leak / `sys.modules` blueprint collision | `env` fixture sets empty `PLUGINS_DIR` and `SDCODEX_ROOT` in `tmp_path`; `start_plugin_probe` is monkeypatched to a no-op. |
| `DATABASE_URL` in developer shell overrides `db_path` | Tests write to real DB | `env` fixture explicitly sets `DATABASE_URL=sqlite:///<tmp_db>` before `create_app()` and asserts URI is under `tmp_path`. |
| `rebuilder._rlog()` writes `.rebuild.log` to repo root | Dirty working tree | `SDCODEX_ROOT` in `env` fixture points to `tmp_path`. |
| Accidental Docker CLI or SDK call | Could touch `testing/` container | `DOCKER_HOST=unix:///nonexistent` in `env` + `subprocess.run` guard blocking `docker` and `git` commands. |
| Vacuous pass on fresh clone (`plugins/` empty or no `docker-compose.override.yml`) | False green | Explicit `pytest.skip` with clear reason when `plugins/` has no installed plugins or override is absent, paired with `tmp_path` unit tests of `apply_volume_config`. |

## Additional Resources

*   `MEMORY.md` — Project record (rebuild history, 4-tier port precedence, Compose split convention, plugin routing rules).
*   `AGENTS.md` — Standing rules (untouched `testing/` deployment, post-task commit/push workflow).
*   `backend/sdcodex/rebuilder.py` — `_interp()` and `_resolve_ports()`.
*   `backend/sdcodex/__init__.py` — `create_app()` and security headers.
*   `backend/sdcodex/api_v1.py` — HTTP routes and `_PAGE_RE`.

## Future Improvements (Deferred Alternatives)

*   **Disposable Docker smoke test** (deferred Alternative A): Throwaway Compose project in `tmp_path` to exercise `swap_helper.py`.
*   **Headless browser UI checks** (deferred Alternative D): Playwright tests for sidebar hover/pin, radial fan, and Tailwind grid breakpoints.
*   **Coverage baseline & threshold:** Add `pytest-cov` once the baseline is measured.
*   **Plugin-owned suites:** Move page-link and backend tests into each plugin repository.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

All files live in the **core checkout**. No file in `testing/` is created, modified, or deleted.

### Bootstrap & Environment Preconditions

*   **Backend:** `python3 -m venv backend/.venv && backend/.venv/bin/pip install -r backend/requirements.txt -r backend/requirements-test.txt`
*   **Frontend:** `cd app && npm ci`

### Phase P0: Harness, Isolation & Smoke Check

*   **`backend/requirements-test.txt` (Create):** Pin `pytest==8.3.4` and `pytest-socket==0.7.0`.
*   **`backend/pytest.ini` (Create):** Set `pythonpath = .` and `testpaths = tests`, with `--disable-socket --allow-hosts=127.0.0.1,::1` in `addopts`.
*   **`backend/conftest.py` (Create):**
    *   `env` fixture (sets `SDCODEX_ROOT`, `PLUGINS_DIR` to empty `tmp_path`, `DATABASE_URL=sqlite:///<tmp_db>`, `SECRET_KEY="test-secret"`, `DOCKER_HOST="unix:///nonexistent"`).
    *   `app_client` fixture (depends on `env`, monkeypatches `updater.start_plugin_probe`, calls `create_app(db_path=str(tmp_db))`, yields `(app, app.test_client())`).
    *   `no_network` autouse fixture (patches `requests.Session.request`, blocks `subprocess.run` calls to `git`/`docker`).
*   **`backend/tests/test_smoke_isolation.py` (Create):** Assert `Path(sdcodex.__file__).is_relative_to(CORE_ROOT)` and `app.config["SQLALCHEMY_DATABASE_URI"]` points under `tmp_path`.
*   **`run_tests.sh` (Create):** Resolve `CORE_ROOT` from script location, print `git rev-parse --short HEAD` + dirty status, run `backend/.venv/bin/pytest` in `backend/` and `npm test` in `app/` (no `set -e` around stages), print summary, exit with first non-zero status.
*   **Verify P0:** `bash run_tests.sh` (backend stage green).

### Phase P1: Backend Pure/Parameterized Logic

*   **`backend/tests/test_rebuilder_interp.py` (Create):** Parametrized tests for `rebuilder._interp(value, env)` covering plain strings, `${VAR}`, `${A:-${B:-5000}}` innermost-first, `$VAR`, `:` / `$` / `{` / `}` exclusions (`${A$B}` vs `${A${B}}`), and 10-pass cycle termination.
*   **`backend/tests/test_rebuilder_ports.py` (Create):** Parametrized tests for `rebuilder._resolve_ports(...)` covering all 9 scenarios in the table above using post-`_interp` `port_specs` and the structural invariants. No `_docker_client` mock needed.
*   **Verify P1:** `backend/.venv/bin/pytest backend/tests/test_rebuilder_*.py` green.

### Phase P2: Backend HTTP Handlers

*   **`backend/tests/test_api_health.py` (Create):**
    *   `GET /api/health` → 200, `{"ok": True, "app": "sdcodex", "backend": True, "version": ...}`.
    *   Security headers on all responses: `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: same-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`.
    *   `Cache-Control: no-store` on `/api/auth`, `/api/profile`, `/api/mcp`, `/api/settings`, `/api/oidc`; absent on `/api/health`.
    *   `GET /api/settings` anonymous → 401 `{"error": "unauthorized"}`.
    *   `POST /api/auth/bootstrap` creates first admin user; second call → 403 `"users already exist"`.
    *   `POST /api/auth/login` sets `sdcodex_session` cookie; `GET /api/settings` succeeds.
    *   `GET /api/mcp/settings` → 401 anonymous, 403 for non-admin user (created directly via `db.session` + `auth.hash_password` + `auth.create_session` cookie).
*   **Verify P2:** `backend/.venv/bin/pytest backend/tests/test_api_health.py` green.

### Phase P3: Static & Contract Checks

*   **`backend/tests/test_compose_split.py` (Create):** Import `VOL_START`, `ENV_START`, `OVERRIDE_SKELETON` from `updater`. Test `apply_volume_config` on `tmp_path` + validate live `docker-compose.override.yml` if present (skip loudly if absent). Assert whole-file YAML validity and `# [<plugin-id>]` placement.
*   **`backend/tests/test_plugin_page_links.py` (Create):** Skip loudly if no plugins installed under `plugins/`; otherwise parse `.html` files with `html.parser`, validate `href`/`src` against `api_v1._PAGE_RE` (allowing `?query`/`#fragment`), and check `plugin.json` `nav_items[].page` parity.
*   **Verify P3:** `backend/.venv/bin/pytest backend/tests/` green.

### Phase P4: Frontend Suite & CI

*   **`app/package.json` & `app/package-lock.json` (Modify):** Add `"test": "vitest run"` and pin `"vitest": "3.1.1"` in `devDependencies`.
*   **`app/vitest.config.ts` (Create) & `app/tsconfig.app.json` (Modify):** Configure Vitest (`environment: 'node'`) and exclude `src/**/*.test.ts` from `tsconfig.app.json` so `npm run build` (`tsc -b && vite build`) stays green.
*   **`app/src/lib/categories.test.ts` (Create):** Test API-to-folder type mapping, pass-through, `Other` fallback, and accent color lookup.
*   **`app/src/lib/scan.test.ts` (Create):** Test `baseModelFromPath` and `baseModelFromMetadata` (with `localStorage`/`indexedDB` stubbed before import if transitively referenced).
*   **`app/src/lib/backend.test.ts` (Create):** Stub `fetch`; test health probe success, `backend unreachable` error, and `NEGATIVE_TTL_MS = 2_000` caching.
*   **`app/src/components/fanIcon.test.ts` (Create) + `app/src/components/fanIcon.tsx` (Modify, optional):** Export pure `resolveIcon(icon, name)` helper and test alias/underscore/initial fallbacks.
*   **`.github/workflows/test.yml` (Create):** Run `bash run_tests.sh` on push/PR to `main`.
*   **Verify P4:** `cd app && npm run lint && npm run build && npm test`, then `bash run_tests.sh` from root.

### Manual Checks (Outside Automated Suite)

*   **Blue-green container swap (`swap_helper.py`):** Trigger an update in the `testing/` UI → verify `sdcodex-swap` swaps containers and preserves port mapping.
*   **Dev Compose stack:** Run `docker compose -f docker-compose.dev.yml up --build` → verify container `sdcodex-dev` and image `sdcodex:dev` are used without touching `sdcodex:latest`.
*   **Browser UI layout:** Inspect sidebar hover-expand/pin, radial fan, and responsive card grids in a browser at Tailwind breakpoints.

*Drafted with EGM*
