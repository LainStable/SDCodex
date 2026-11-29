# Goldfish Annotated Review Report

Status: resolved

**Target:** `docs/designs/automated-test-suite.md` (`full file`, lines 1–815)
**Sources:** `critic_report.md`, `implementation_readiness_report.md`, `comprehension_report.md`, `zoom_out_report.md`

## Prioritized Findings & AI Suggestions

### [Issue 1] [`egm-design` / `egm-structural` / `egm-style` / `egm-zoom-out` / `egm-comprehension` / `egm-implementation-readiness`] - Severity: Blocker
*   **Affected Scope:** [Lines 164-212](docs/designs/automated-test-suite.md#L164-L212) ("Where the suite lives"), [Lines 541-546](docs/designs/automated-test-suite.md#L541-L546), [Lines 728-783](docs/designs/automated-test-suite.md#L728-L783) ("Placement Rules")
*   **Discrepancy Description:** The design claims to leave the `testing/` test deployment untouched, yet places all new test files (`run_tests.sh`, `backend/tests/`, `backend/conftest.py`, `app/src/**/*.test.ts`) inside `testing/` and modifies `testing/app/package.json` (which `Dockerfile` reads via `npm ci` and `npm run build`). Placement rules are stated in three mutually inconsistent ways, and `AGENTS.md` actually protects the deployed test environment while requiring all work to stay inside the core checkout.
*   **Rationale:** Modifying `testing/` violates the untouched-deployment rule, breaks `testing/app`'s `tsc -b` build when `.test.ts` files are added without test config, and creates a split-brain repository problem for CI and developers.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Moving the suite into the core repository (`backend/tests/`, `app/src/**/*.test.ts`, `run_tests.sh` at core root) satisfies `AGENTS.md` ("All work stays inside this checkout" and "test environment must remain untouched"), eliminates the cross-tree import/lockfile/revision-drift issues, and delivers CUJ 1 literally.
*   ***Proposed Edit:***
    *   Location: `## Technical Plan (Architecture)` → `### Where the suite lives`, `## Detailed Implementation Plan`, and `### Placement Rules for the Suite's Own Files`
    *   Change: Relocate the suite's target files to the core checkout (`run_tests.sh`, `backend/tests/`, `backend/conftest.py`, `backend/requirements-test.txt`, `app/src/**/*.test.ts`, `app/vitest.config.ts`, `app/tsconfig.test.json`), state explicitly that `testing/` is never read or modified, and remove the `### Placement Rules for the Suite's Own Files` section.

### [Issue 2] [`egm-design` / `egm-implementation-readiness` / `egm-comprehension`] - Severity: Blocker
*   **Affected Scope:** [Lines 197-205](docs/designs/automated-test-suite.md#L197-L205), [Lines 573-585](docs/designs/automated-test-suite.md#L573-L585) (Item 3 `core_root` & `sys.path`), [Lines 718-727](docs/designs/automated-test-suite.md#L718-L727) (Item 14)
*   **Discrepancy Description:** `core_root` defaults to `../` from `testing/backend/conftest.py`, which resolves to `testing/` itself (not core), and both trees contain `backend/sdcodex/__init__.py` so the guard passes on the stale tree. Furthermore, pytest imports test modules during collection before a `sys.path` fixture runs, binding stale `testing/backend/sdcodex/` into `sys.modules`. No revision contract binds the tested checkout to a commit.
*   **Rationale:** Creates a silent false-green trap where the suite tests stale code while reporting success.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** If Issue 1 moves the suite to core, the cross-tree `core_root`/`sys.path` mechanism is no longer needed (just add a smoke assertion that `Path(sdcodex.__file__).is_relative_to(REPO_ROOT)` and record `git rev-parse HEAD` + dirty status in the test report). If `testing/` placement is retained, `core_root` must default to `Path(__file__).parents[2]` with `realpath` identity rejection against `testing_root` and `pythonpath` in `testing/pytest.ini`.
*   ***Proposed Edit:***
    *   Location: `testing/backend/conftest.py` (Item 3) and `testing/AGENTS.md` (Item 14)
    *   Change: Remove cross-tree `core_root`/`sys.path` indirection in favor of core-native `pytest.ini` `pythonpath = backend`, add a smoke test asserting `sdcodex.__file__` resolves inside the active checkout, and log the tested `HEAD` commit + dirty state.

### [Issue 3] [`egm-design`] - Severity: Blocker
*   **Affected Scope:** [Lines 36-41](docs/designs/automated-test-suite.md#L36-L41) ("The Problem"), [Lines 293-297](docs/designs/automated-test-suite.md#L293-L297)
*   **Discrepancy Description:** The headline problem statement cites the `me.stop()` self-kill flaw, which is already fixed in `rebuilder.py:517` via `swap_helper.py`, while the suite explicitly excludes the Docker-dependent swap path where any recurrence would live.
*   **Rationale:** Justifying a test suite with a fixed bug in excluded code misrepresents what the suite protects.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Verified in `critic_report.md` against `rebuilder.py` and `swap_helper.py`. Revising the problem framing to state that `me.stop()` was already replaced by `swap_helper.py` and focusing on the current pure-logic risks (`_resolve_ports()`, `_interp()`, Compose split, plugin routing) makes the justification accurate.
*   ***Proposed Edit:***
    *   Location: `## The Problem` (lines 36-41)
    *   Change: Note that the `me.stop()` self-kill was fixed by delegating the swap to `swap_helper.py`, and frame the suite's value around pinning the non-Docker contracts (`_resolve_ports()`, `_interp()`, Compose override split, plugin page routing, and HTTP auth/security headers).

### [Issue 4] [`egm-structural`] - Severity: Blocker
*   **Affected Scope:** [Lines 451-497](docs/designs/automated-test-suite.md#L451-L497) ("Non-Functional Requirements")
*   **Discrepancy Description:** The mandatory `## Risks & Mitigations` section is missing. Risk-related content is scattered across Security & privacy, Runtime & cost, Non-Goals, and Open Questions.
*   **Rationale:** Violates the feature-spec document template standard.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Adding a dedicated `## Risks & Mitigations` section consolidates failure modes, security exposures, and scalability limits in one place.
*   ***Proposed Edit:***
    *   Location: After `## Non-Functional Requirements` (before `## Additional Resources`)
    *   Change: Insert `## Risks & Mitigations` covering: test-to-prod DB/secret leakage, background thread network calls (`start_plugin_probe`), Docker socket accidental invocation, stale test fixtures, and vacuous plugin checks on fresh clones.

### [Issue 5] [`egm-structural` / `egm-style` / `egm-design`] - Severity: Blocker
*   **Affected Scope:** [Lines 78-89](docs/designs/automated-test-suite.md#L78-L89) ("Non-Goals"), [Lines 352-364](docs/designs/automated-test-suite.md#L352-L364) ("What is not being built")
*   **Discrepancy Description:** `## Non-Goals` and `### What is not being built` state the same exclusions twice, with the plugin-repositories exclusion only appearing in the second list.
*   **Rationale:** Two normative scope lists will drift.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Consolidating into `## Non-Goals` removes duplication and keeps one normative scope contract.
*   ***Proposed Edit:***
    *   Location: `## Non-Goals` (lines 78-89) and `### What is not being built` (lines 352-364)
    *   Change: Move the plugin-owned suites exclusion into `## Non-Goals` and delete `### What is not being built`.

### [Issue 6] [`egm-design` / `egm-style`] - Severity: Blocker
*   **Affected Scope:** [Lines 366-450](docs/designs/automated-test-suite.md#L366-L450) ("Alternatives Considered")
*   **Discrepancy Description:** Alternatives A–E dismiss viable designs on preference or sequencing grounds rather than technical trade-offs (e.g., Alternative A ignores disposable Docker Compose projects; Alternative B misstates core placement as violating the deployment rule; Alternative C argues sequencing).
*   **Rationale:** Fails the Alternatives Rule requiring specific, documented technical reasons.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Updating Alternatives Considered to accurately evaluate core-owned tests, dedicated test repo, disposable Docker Compose integration, and extracting the rebuild state machine brings it into compliance.
*   ***Proposed Edit:***
    *   Location: `## Alternatives Considered` (lines 366-450)
    *   Change: Update Alternative A to evaluate a disposable `sdcodex-test` Compose project (cost/CI daemon trade-off), update Alternative B to reflect the chosen placement decision accurately, and clarify Alternative C's risk/reward of refactoring `rebuilder.py` without existing tests.

### [Issue 7] [`egm-zoom-out` / `egm-design` / `egm-style` / `egm-implementation-readiness`] - Severity: Blocker
*   **Affected Scope:** [Lines 258-270](docs/designs/automated-test-suite.md#L258-L270), [Lines 586-597](docs/designs/automated-test-suite.md#L586-L597) (Item 3 `app` & `env` fixtures)
*   **Discrepancy Description:** `create_app()` is not a pure factory: it calls `load_plugins(app)`, `start_plugin_probe()` (which spawns a daemon thread running `git ls-remote`), and `download_manager.init_app(app)`. Additionally, `SQLALCHEMY_DATABASE_URI` unconditionally prefers `DATABASE_URL` over `db_path`, while `db_path` still steers where `.secret_key` is written.
*   **Rationale:** Without isolating `SDCODEX_ROOT`, `PLUGINS_DIR`, `DATABASE_URL`, and `start_plugin_probe`, tests can load live plugins into `sys.modules`, spawn network threads, or write `.secret_key`/DB files into the checkout.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Verified in `backend/sdcodex/__init__.py:19-29, 122-136, 228-243`. Using `tmp_path_factory` for a session/function temp dir and setting `SDCODEX_ROOT`, `PLUGINS_DIR` (empty temp dir), `DATABASE_URL`, and `SECRET_KEY` (plus patching `start_plugin_probe`) closes all four leaks cleanly.
*   ***Proposed Edit:***
    *   Location: `## Technical Plan` → Backend suite & Item 3 (`conftest.py`)
    *   Change: Specify an `env` fixture (applied before `app`) that sets `SDCODEX_ROOT`, `PLUGINS_DIR` (empty `tmp_path`), `DATABASE_URL=sqlite:///<same_db_file>`, and `SECRET_KEY`, and passes the identical `db_file` to `create_app(db_path=...)` while monkeypatching `updater.start_plugin_probe` to a no-op. Assert `app.config["SQLALCHEMY_DATABASE_URI"]` and `.secret_key` reside under `tmp_path`.

### [Issue 8] [`egm-implementation-readiness` / `egm-comprehension` / `egm-zoom-out`] - Severity: Blocker
*   **Affected Scope:** [Lines 147-154](docs/designs/automated-test-suite.md#L147-L154), [Lines 668-716](docs/designs/automated-test-suite.md#L668-L716) (Items 9–13), [Lines 785-801](docs/designs/automated-test-suite.md#L785-L801)
*   **Discrepancy Description:** The frontend runner is left undecided between Vitest and `node --test`, yet `node --test` cannot run `.ts`/`.tsx` on Node 20 without a transform, and adding `.test.ts` under `app/src/` breaks `tsc -b` in `npm run build` unless `tsconfig` excludes them or a `tsconfig.test.json` is added. `package-lock.json` and `vitest.config.ts` are missing from Target Files.
*   **Rationale:** Implementers cannot write or run items 9–13 without deciding the runner and adding the missing config files.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Selecting **Vitest** (matching Vite 8 + TypeScript) and listing `app/vitest.config.ts`, `app/tsconfig.test.json` (or excluding `**/*.test.ts` in `tsconfig.app.json`), and `app/package-lock.json` resolves both the transform requirement and `npm run build` compatibility.
*   ***Proposed Edit:***
    *   Location: `## Open Questions`, Item 9 (`app/package.json`), and Target Files list
    *   Change: Commit to `vitest` (pinned, e.g., `3.x`), remove the `npx` and `node --test` fallback options, and add `app/vitest.config.ts`, `app/tsconfig.app.json` (exclude `**/*.test.ts`), and `app/package-lock.json` to Target Files.

### [Issue 9] [`egm-implementation-readiness`] - Severity: Blocker
*   **Affected Scope:** [Lines 549-567](docs/designs/automated-test-suite.md#L549-L567) (Items 1–2), [Lines 668-675](docs/designs/automated-test-suite.md#L668-L675) (Item 9), [Lines 790-796](docs/designs/automated-test-suite.md#L790-L796)
*   **Discrepancy Description:** `requirements-test.txt` and `package.json` say "pinned to exact versions" without giving any version numbers, and no step creates the virtualenv, installs `requirements-test.txt` / `backend/requirements.txt`, or runs `npm ci`.
*   **Rationale:** Violates the Zero-Decision Rule and leaves CUJ 1 ("one command") unprovisioned.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** An implementer needs exact pinned versions and an explicit bootstrap/preconditions section to make `run_tests.sh` work on a clean checkout.
*   ***Proposed Edit:***
    *   Location: Item 2 (`requirements-test.txt`), Item 9 (`package.json`), and a new `### Bootstrap & Environment` subsection
    *   Change: Pin `pytest==8.3.4` (and `pytest-socket==0.7.0`; drop `pytest-cov` if no coverage command is run, or pin `pytest-cov==6.0.0`), pin `vitest` in `package.json`, and specify the exact venv (`backend/.venv`) + `pip install -r` + `npm ci` bootstrap commands.

### [Issue 10] [`egm-implementation-readiness`] - Severity: Blocker
*   **Affected Scope:** [Lines 541-727](docs/designs/automated-test-suite.md#L541-L727) ("Detailed Implementation Plan")
*   **Discrepancy Description:** The 14-item list is ordered by file rather than build order, leaving the suite red until item 13 because `run_tests.sh` (item 1) invokes stages that do not exist yet.
*   **Rationale:** Violates the Phasing requirement ("each phase leaves the codebase stable, buildable, and testable").
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Grouping the items into phases P0–P4 ensures every phase has a green verification command.
*   ***Proposed Edit:***
    *   Location: `## Detailed Implementation Plan`
    *   Change: Reorganize into **P0** (harness + `sdcodex.__file__` smoke test + isolation fixtures), **P1** (backend pure: `_interp`, `_resolve_ports`), **P2** (backend HTTP: health, auth, headers), **P3** (static checks: Compose split, plugin page links), **P4** (frontend: Vitest config + 4 unit test files).

### [Issue 11] [`egm-zoom-out`] - Severity: Major
*   **Affected Scope:** [Lines 299-304](docs/designs/automated-test-suite.md#L299-L304), [Line 627](docs/designs/automated-test-suite.md#L627) (Item 5)
*   **Discrepancy Description:** Claims `rebuilder._docker_client()` is the single function constructing the Docker SDK client, whereas `backend/sdcodex/swap_helper.py:63` constructs `docker.DockerClient(...)` inline. Also, `_resolve_ports()` never calls `_docker_client()`.
*   **Rationale:** Misstates the Docker surface and puts a dead monkeypatch in Item 5.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Verified in `rebuilder.py` and `swap_helper.py`.
*   ***Proposed Edit:***
    *   Location: Lines 299-304 and Item 5 (line 627)
    *   Change: Clarify that `_docker_client()` is the constructor for the app-side rebuild thread only (`swap_helper.py` constructs its own client), and remove the `_docker_client` monkeypatch from Item 5 (`_resolve_ports` tests).

### [Issue 12] [`egm-zoom-out` / `egm-implementation-readiness`] - Severity: Major
*   **Affected Scope:** [Lines 313-316](docs/designs/automated-test-suite.md#L313-L316), [Lines 688-696](docs/designs/automated-test-suite.md#L688-L696) (Item 11)
*   **Discrepancy Description:** Claims `baseModelFromPath` implements the sidecar → safetensors header → path tokens fallback chain. In `app/src/lib/scan.ts:317-329`, `baseModelFromPath(path)` is a pure path-token matcher; the async chain is `resolveRecordBaseModel()` (`scan.ts:335-379`), which depends on IndexedDB and `FileSystemDirectoryHandle`.
*   **Rationale:** Item 11 targets the wrong function for the stated assertions.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Verified in `app/src/lib/scan.ts`. Splitting Item 11 into the two pure exported functions `baseModelFromPath` and `baseModelFromMetadata` keeps the "no DOM / no File System Access API" constraint honest.
*   ***Proposed Edit:***
    *   Location: Lines 313-316 and Item 11 (lines 688-696)
    *   Change: Re-scope Item 11 to test `baseModelFromPath` (path-token matching) and `baseModelFromMetadata` (safetensors header keys), and state that `resolveRecordBaseModel` orchestration is out of scope due to File System Access API / IndexedDB dependencies.

### [Issue 13] [`egm-zoom-out` / `egm-comprehension` / `egm-implementation-readiness`] - Severity: Major
*   **Affected Scope:** [Lines 478-480](docs/designs/automated-test-suite.md#L478-L480), [Lines 594-597](docs/designs/automated-test-suite.md#L594-L597) (Item 3 `no_network`)
*   **Discrepancy Description:** The `no_network` fixture patches `requests.Session.request` and `socket.socket`. Earlier stages claimed `requests.get` bypasses `Session.request`, while `implementation_readiness_report.md` (C3) verified `requests.api.request` *does* call `session.request`. However, `socket.socket` breaks pytest/Flask machinery, and `updater._git()` runs `subprocess.run(["git", ...])` which bypasses Python sockets entirely.
*   **Rationale:** `socket.socket` is too broad and `git` subprocesses are unguarded.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Per `implementation_readiness_report.md` C3, the `requests.Session.request` stub works (contesting the earlier `Session.send` claim), but replacing the `socket.socket` stub with `pytest-socket` (allowing localhost) and blocking `git` subprocesses via empty `SDCODEX_ROOT`/`PLUGINS_DIR` (or monkeypatching `updater._git`) makes the network guard both safe and complete.
*   ***Proposed Edit:***
    *   Location: Item 3 (`no_network` fixture) and `### Runtime and cost`
    *   Change: Replace `socket.socket` patching with `pytest-socket` (`--disable-socket --allow-hosts=127.0.0.1,::1`), keep `requests.Session.request` patching, and state that `git` subprocesses are blocked by pointing `SDCODEX_ROOT`/`PLUGINS_DIR` at empty temp dirs (plus monkeypatching `updater._git`).

### [Issue 14] [`egm-comprehension` / `egm-implementation-readiness`] - Severity: Major
*   **Affected Scope:** [Lines 102-108](docs/designs/automated-test-suite.md#L102-L108) (CUJ 2), [Lines 283-291](docs/designs/automated-test-suite.md#L283-L291), [Lines 615-627](docs/designs/automated-test-suite.md#L615-L627) (Item 5)
*   **Discrepancy Description:** The four-tier port precedence and all nine port scenarios are only named, with no inputs or expected outputs. Furthermore, Item 5's structural invariant (*"a live port is never replaced by `5000` when a live binding was supplied"*) contradicts `rebuilder.py:634-645` when `.env` is affirmatively edited post-start to `5000`, and `port_specs` must be specified as post-`_interp` strings.
*   **Rationale:** Implementers cannot write `test_rebuilder_ports.py` without reverse-engineering `MEMORY.md` and `rebuilder.py`, and the stated structural invariant would fail against intended behaviour.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Verified in `rebuilder.py:608-652` and `implementation_readiness_report.md` M1–M2.
*   ***Proposed Edit:***
    *   Location: `### The backend suite` and Item 5 (`test_rebuilder_ports.py`)
    *   Change: Add a table enumerating the 4 precedence tiers and all 9 scenarios with literal post-`_interp` `port_specs`, `live_port`, `startup_env`, `file_env`, `env_mtime`, `started_at`, and expected `{"5000/tcp": ...}` output; restate the structural invariant as *"live binding is preserved on every path except the affirmative post-start `.env` edit branch"*.

### [Issue 15] [`egm-implementation-readiness`] - Severity: Major
*   **Affected Scope:** [Lines 283-291](docs/designs/automated-test-suite.md#L283-L291), [Lines 615-627](docs/designs/automated-test-suite.md#L615-L627) (Item 5)
*   **Discrepancy Description:** `_resolve_ports` calls `_rlog()`, which appends to `<root_dir()>/.rebuild.log`. Without `SDCODEX_ROOT` isolated to `tmp_path`, the test writes into the checkout declared read-only.
*   **Rationale:** Violates the non-writing NFR.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Verified in `rebuilder.py:305-312, 629-648`. Isolating `SDCODEX_ROOT` in the `env` fixture (Issue 7) resolves this automatically.
*   ***Proposed Edit:***
    *   Location: Item 3 (`env` fixture) and Item 5
    *   Change: Note that `SDCODEX_ROOT` pointing to `tmp_path` redirects `_rlog()` out of the checkout, and note its coupling to `/api/health`'s `version` field via `updater.local_core_version()`.

### [Issue 16] [`egm-design`] - Severity: Major
*   **Affected Scope:** [Lines 129-136](docs/designs/automated-test-suite.md#L129-L136) (CUJ 5), [Lines 299-304](docs/designs/automated-test-suite.md#L299-L304)
*   **Discrepancy Description:** The "never touches Docker" guarantee relies solely on monkeypatching `_docker_client()`, which does not catch direct `docker` CLI subprocesses or other Docker SDK imports.
*   **Rationale:** Asserted rather than tested.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Adding a check that `DOCKER_HOST` is unset/invalid or `subprocess.run` rejects `docker` commands in the test environment makes the guarantee enforceable.
*   ***Proposed Edit:***
    *   Location: Item 3 (`conftest.py`) and CUJ 5
    *   Change: Add an autouse guard (or `DOCKER_HOST=unix:///nonexistent` in `env` + `subprocess.run` guard against `docker`) so any accidental Docker SDK or CLI call fails immediately.

### [Issue 17] [`egm-design` / `egm-zoom-out` / `egm-implementation-readiness` / `egm-style`] - Severity: Major
*   **Affected Scope:** [Lines 110-118](docs/designs/automated-test-suite.md#L110-L118) (CUJ 3), [Lines 333-339](docs/designs/automated-test-suite.md#L333-L339), [Lines 648-656](docs/designs/automated-test-suite.md#L648-L656) (Item 7)
*   **Discrepancy Description:** The Compose-split assertions differ across CUJ 3, Architecture, and Item 7. Furthermore, `docker-compose.override.yml` is gitignored and absent on a fresh clone, and the marker format (`      # --- PLUGIN VOLUMES START ---`) has no `END` marker, so slicing between markers yields a non-YAML list fragment.
*   **Rationale:** Fails on fresh clones and slices an unparseable fragment.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Verified in `updater.py:1047-1056, 1101-1105` and `.gitignore:36`.
*   ***Proposed Edit:***
    *   Location: `### The Compose split` and Item 7 (`test_compose_split.py`)
    *   Change: Define the contract once: import `VOL_START`, `ENV_START`, and `OVERRIDE_SKELETON` from `updater`, skip loudly if `docker-compose.override.yml` is absent (or test `apply_volume_config` against a `tmp_path` copy), assert whole-file YAML validity, and assert `# [<plugin-id>]` lines appear only inside the marker-bounded regions. Replace the byte-identity check with `git diff --quiet -- docker-compose.yml` (or drop if dirty working trees are expected).

### [Issue 18] [`egm-design` / `egm-zoom-out` / `egm-implementation-readiness`] - Severity: Major
*   **Affected Scope:** [Lines 120-127](docs/designs/automated-test-suite.md#L120-L127) (CUJ 4), [Lines 341-350](docs/designs/automated-test-suite.md#L341-L350), [Lines 658-666](docs/designs/automated-test-suite.md#L658-L666) (Item 8)
*   **Discrepancy Description:** Regex over `href` misses `src`, single-quoted attributes, query parameters (`?album=...`), and relative links without `.html`; it also ignores `nav_items[].page` manifest-to-file parity. On a fresh clone, `plugins/` contains only `.gitkeep`, so the test passes vacuously.
*   **Rationale:** Vacuous pass on fresh clones and incomplete routing validation.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Verified in `.gitignore:56-57` and `api_v1.py:1788`.
*   ***Proposed Edit:***
    *   Location: `### Plugin page links` and Item 8 (`test_plugin_page_links.py`)
    *   Change: Use Python's `html.parser` to check `href`/`src`, validate against `api_v1._PAGE_RE` (allowing `?query` and `#fragment`), verify `plugin.json`'s `nav_items[].page` matches existing `.html` files, and `pytest.skip` loudly if no plugins are installed under `plugins/`.

### [Issue 19] [`egm-comprehension` / `egm-implementation-readiness`] - Severity: Major
*   **Affected Scope:** [Lines 258-270](docs/designs/automated-test-suite.md#L258-L270), [Lines 629-646](docs/designs/automated-test-suite.md#L629-L646) (Item 6 `test_api_health.py`)
*   **Discrepancy Description:** Item 6 omits exact routes ("a protected route", "an admin-only route"), expected JSON bodies, the `Permissions-Policy` literal header value, the full `no-store` prefix tuple, and how to create a non-admin user (no `/api/users` route exists).
*   **Rationale:** Implementers cannot write `test_api_health.py` without reading `api_v1.py` and `auth.py`.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Verified in `api_v1.py:122, 131-135, 173-214, 1206-1212` and `__init__.py:146-158`.
*   ***Proposed Edit:***
    *   Location: Item 6 (`test_api_health.py`)
    *   Change: Name `GET /api/health` (`{"ok": True, "app": "sdcodex", "backend": True, "version": ...}`), `GET /api/settings` (401 `{"error": "unauthorized"}`), `GET /api/mcp/settings` (403 for non-admin, 401 anonymous), `Permissions-Policy: camera=(), microphone=(), geolocation=()`, the 5 `no-store` prefixes, and direct-DB `User` + `auth.create_session()` cookie `sdcodex_session` setup for the non-admin case.

### [Issue 20] [`egm-implementation-readiness`] - Severity: Major
*   **Affected Scope:** [Lines 599-613](docs/designs/automated-test-suite.md#L599-L613) (Item 4 `test_rebuilder_interp.py`)
*   **Discrepancy Description:** Item 4 references "the implementation's maximum pass count" (literal `10`, unexposed), omits the bare `$VAR` syntax and `:` exclusion, and states `${A${B}}` is not substituted when in fact the inner `${B}` substitutes first.
*   **Rationale:** Unobservable assertion and inaccurate edge-case specification.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Verified in `rebuilder.py:127-149`.
*   ***Proposed Edit:***
    *   Location: Item 4 (`test_rebuilder_interp.py`)
    *   Change: Specify literal inputs and expected outputs, state the `10`-pass bound, add a `$VAR` case, include `:` in excluded name characters, and distinguish `${A$B}` (unsubstituted) from `${A${B}}` (inner `${B}` substituted first).

### [Issue 21] [`egm-implementation-readiness` / `egm-comprehension`] - Severity: Major
*   **Affected Scope:** [Lines 320-322](docs/designs/automated-test-suite.md#L320-L322), [Lines 708-716](docs/designs/automated-test-suite.md#L708-L716) (Item 13 `fanIcon.test.ts`)
*   **Discrepancy Description:** `ICON_ALIASES`, `ICON_PATHS`, and underscore-to-hyphen normalization in `app/src/components/fanIcon.tsx` are module-private inside the JSX component, so testing them without a DOM renderer is impossible without exporting a pure helper.
*   **Rationale:** Contradicts the "no DOM / no production refactor" constraints.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Verified in `app/src/components/fanIcon.tsx:4, 50, 80`.
*   ***Proposed Edit:***
    *   Location: Item 13 (`fanIcon.test.ts`) and `## Non-Goals`
    *   Change: Either extract and export `resolveIcon(icon, name)` as a 1-file minimal seam (noting the exception in `## Non-Goals`), or move `fanIcon` glyph verification to `### Manual Checks`.

### [Issue 22] [`egm-structural` / `egm-style` / `egm-design` / `egm-comprehension`] - Severity: Major
*   **Affected Scope:** [Lines 140-161](docs/designs/automated-test-suite.md#L140-L161) ("Open Questions"), [Lines 517-538](docs/designs/automated-test-suite.md#L517-L538) ("Future Improvements")
*   **Discrepancy Description:** Four of five Open Questions are answered later in the document without being marked Resolved; `Future Improvements` re-proposes three explicitly rejected designs without marking them as deferred alternatives.
*   **Rationale:** Broken decision tracking.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Marking questions Resolved/Open in place and labeling deferred alternatives cleanly resolves the contradiction.
*   ***Proposed Edit:***
    *   Location: `## Open Questions` and `## Future Improvements`
    *   Change: Mark Language, Docker stubbing depth, Frontend runner, and Plugin coverage as **Resolved** (with one-line answers), resolve or scope **CI trigger** to core's GitHub workflow, and frame `## Future Improvements` items as deferred alternatives with revival criteria.

### [Issue 23] [`egm-structural` / `egm-style` / `egm-implementation-readiness`] - Severity: Major
*   **Affected Scope:** [Lines 214-256](docs/designs/automated-test-suite.md#L214-L256), [Lines 549-559](docs/designs/automated-test-suite.md#L549-L559) (Item 1), [Lines 790-796](docs/designs/automated-test-suite.md#L790-L796)
*   **Discrepancy Description:** The single-command pipeline is described inconsistently (2 stages vs 3 stages), the ASCII diagram has 4 columns for 3 boxes, and `--backend-only` / `--plugin-only` both map to `pytest` in the same directory.
*   **Rationale:** Contradictory CLI contract and malformed diagram.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Aligning on 2 stages (Backend+Plugin `pytest` and Frontend `vitest`) or giving `test_plugin_page_links.py` an explicit `--ignore` / target path fixes both the diagram and `run_tests.sh`.
*   ***Proposed Edit:***
    *   Location: `### Two suites, two runners, one entry point`, Item 1, and `### Verification Plan`
    *   Change: Fix the ASCII diagram, define the exact stage invocations (`pytest tests/ --ignore=tests/test_plugin_page_links.py`, `npm test`, `pytest tests/test_plugin_page_links.py` — or collapse to 2 stages), and state exit-code behaviour ("exit with the first non-zero status in run order after all stages complete").

### [Issue 24] [`egm-design` / `egm-zoom-out`] - Severity: Major
*   **Affected Scope:** [Lines 68-76](docs/designs/automated-test-suite.md#L68-L76), [Lines 155-157](docs/designs/automated-test-suite.md#L155-L157)
*   **Discrepancy Description:** The goal is to catch failures "before a change reaches the deployment", but no CI workflow, pre-push hook, or release gate is specified.
*   **Rationale:** Without an enforcement mechanism, the suite is purely advisory.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Once the suite lives in core (Issue 1), a standard GitHub Actions workflow on push/PR to `main` (and release) can run `bash run_tests.sh` directly.
*   ***Proposed Edit:***
    *   Location: `## Proposed Architecture` and `## Open Questions` (CI trigger)
    *   Change: Specify a CI workflow (`.github/workflows/test.yml` or existing release workflow) running `bash run_tests.sh` on push/PR to `main`.

### [Issue 25] [`egm-design` / `egm-comprehension`] - Severity: Major
*   **Affected Scope:** [Lines 453-469](docs/designs/automated-test-suite.md#L453-L469) ("Security and privacy")
*   **Discrepancy Description:** Omits temp-file permissions/cleanup for `.secret_key` and SQLite DBs, redaction of tokens/cookies in failure output, and localhost exclusion in network rules.
*   **Rationale:** Incomplete security specification.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Adding these rules to `## Risks & Mitigations` / `### Security and privacy` closes the gap.
*   ***Proposed Edit:***
    *   Location: `### Security and privacy` / `## Risks & Mitigations`
    *   Change: State that `tmp_path` DBs and `.secret_key` are cleaned up by pytest, fixtures use hardcoded obviously-fake tokens (never reading `.env`), and `pytest-socket` allows `127.0.0.1`/`::1` only for in-process Flask testing.

### [Issue 26] [`egm-design` / `egm-style`] - Severity: Major
*   **Affected Scope:** [Lines 66-76](docs/designs/automated-test-suite.md#L66-L76), [Lines 253-256](docs/designs/automated-test-suite.md#L253-L256), [Lines 470-480](docs/designs/automated-test-suite.md#L470-L480)
*   **Discrepancy Description:** Uses unquantified claims ("complete in seconds", "a few seconds", "twenty places", "large install").
*   **Rationale:** Requirements without thresholds cannot fail.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** Replacing vague quantifiers with concrete targets (e.g., `< 15 s` total local runtime) makes the NFR testable.
*   ***Proposed Edit:***
    *   Location: `## Goals` and `### Runtime and cost`
    *   Change: Replace "complete in seconds" / "a few seconds" with a concrete target (`< 15 s` total local runtime for backend + frontend suites).

### [Issue 27] [`egm-style` / `egm-comprehension` / `egm-structural`] - Severity: Major
*   **Affected Scope:** [Lines 9-20](docs/designs/automated-test-suite.md#L9-L20) ("Overview"), [Lines 162-163](docs/designs/automated-test-suite.md#L162-L163), Throughout
*   **Discrepancy Description:** Terminology drifts across sections ("sibling repository" / "test environment" / "core tree" / "core checkout"), Overview reads as advocacy with an uncalibrated frontend claim, and `## Technical Plan (Architecture)` conflates the section name with the H2 Technical Plan at line 541.
*   **Rationale:** Causes reader confusion and template non-compliance.
*   ***AI Suggestion:*** PROPOSE FIX
*   ***Justification:*** A short glossary, factual Overview, and renaming to `## Proposed Architecture` clean up all three issues.
*   ***Proposed Edit:***
    *   Location: Top of `## Overview`, `## Technical Plan (Architecture)`
    *   Change: Trim Overview to factual scope, add a 4-term glossary (`core checkout`, `test deployment`, `backend suite`, `frontend suite`), and rename `## Technical Plan (Architecture)` to `## Proposed Architecture`.

### [Issue 28] [`egm-style` / `egm-structural` / `egm-comprehension` / `egm-zoom-out` / `egm-implementation-readiness`] - Severity: Nit
*   **Affected Scope:** Throughout (`critic_report.md` Nits 1–18, `comprehension_report.md` Nits 13–20, `zoom_out_report.md` Nits N2/N4, `implementation_readiness_report.md` Nits N1/N5–N12)
*   **Discrepancy Description:** Editorial and minor clarity nits: dated correction blockquote interrupting Problem narrative; `--- PLUGIN ENV START ---` introduced then unused; `Permissions-Policy` tautology; `NEGATIVE_TTL_MS` (`2000` ms) unstated; `pytest-cov` added without `--cov` invocation; Manual Checks phrased as subjects rather than command → expected output; dangling references to "the brief" and "five inputs" for `_resolve_ports` (actually six).
*   **Rationale:** Minor polish items that do not block correctness once the Blockers/Majors above are resolved.
*   ***AI Suggestion:*** DECLINE
*   ***Justification:*** Recorded for completeness per `egm-resolve` Nit policy; no separate edits required beyond what the Blocker/Major fixes already address.
*   ***Proposed Edit:***
    *   Location: N/A
    *   Change: None (recorded only).
