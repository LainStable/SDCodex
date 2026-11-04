# Stage 5 — Initial Zoom Out Review

**Target:** `docs/designs/automated-test-suite.md` (815 lines, full file)
**Standard:** `resources/document_standards/zoom-out-standard.md`
**Reviewer:** `egm-zoom-out` (Skeptical Architect)
**GoldfishContext:** `AGENTS.md`, `MEMORY.md`, `backend/sdcodex/rebuilder.py`, `backend/sdcodex/__init__.py`

---

## Context Sufficiency — PASS

The objective, problem, goals, non-goals and CUJs are clear enough to review.
No context request needed.

## Verdict

**Do not proceed to implementation.** The problem framing and the reuse
analysis are sound — the seam-based approach is the right call, and the design
correctly avoids the "refactor production code first" trap. But one structural
flaw in the placement decision invalidates the primary user journey, and four
load-bearing factual claims about the code are false.

**9 Blocker/Major · 5 Nit.**

---

## Blocker

### B1 — The suite lives in a different checkout than the code it tests, so CUJ 1 cannot be delivered

**Claim** (lines 164–212, and item 1's preamble at line 543): *"Every file
below lives in the `testing/` sibling repository."*

The design states the problem itself:

> *"This means the suite is not self-contained inside `testing/`: it needs a path
> to the core checkout."* (line 207)

Goal (line 68) is *"Provide one command that runs every test in the project
and exits non-zero on failure"*, and CUJ 1 (lines 95–99) is a developer who
has modified `backend/sdcodex/` or `app/src/` running the test command "from
the repository root". A suite in a sibling checkout does not satisfy that.
The developer edits core, then `cd`s to a checkout that is 25 commits behind,
points it back at core via an environment variable, and runs there. The
failure mode is forgetting — and the suite stays green against stale code,
which inverts the *"make a red result meaningful"* goal (line 76).

**The over-generalisation.** `MEMORY.md:148–151` protects *the deployed
directory*: *"Pull + build the Docker image, run the app in a separate
directory … That test directory must never be edited or modified."* That rule
is about the **deployed application directory**, not about the `testing/`
repository the design treats as a placement constraint. `MEMORY.md:97` says
`testing/` is a sibling repo never pushed into core — a statement about
*vendoring*, not a prohibition on core carrying a suite.

**The fix.** The suite belongs in core (`backend/tests/`, `app/src/**/*.test.ts`),
so it travels with the code, satisfies CUJ 1 literally, and runs on the
modified branch. The deployed `testing/` directory stays untouched, because a
test suite never needs to run inside the deployment. If the sibling repo must
also carry it, it should be a generated copy or a symlink, not a second
divergent implementation.

If sibling placement is a hard constraint the design was handed, then it must
say plainly that CUJ 1 as written is not satisfiable, and rewrite the CUJ —
rather than presenting a design whose stated user journey its own architecture
cannot deliver.

### B2 — `create_app()` is not a pure factory: it loads plugins and starts a networked background thread

**Claim** (lines 266–270): *"HTTP handlers are exercised through Flask's
`test_client()`. The request path is the real one."* And line 18: *"The suite
runs from a single command, needs no Docker daemon and no running stack."*

`backend/sdcodex/__init__.py:228–243`:

```python
    try:
        from .updater import load_plugins, start_plugin_probe

        load_plugins(app)          # line 232
        start_plugin_probe()        # line 236
    except Exception:
        app.logger.warning("Plugin loader failed", exc_info=True)

    from .download_manager import download_manager

    download_manager.init_app(app)  # line 243
```

`start_plugin_probe()` (`updater.py:700–722`) spawns a daemon thread that runs
`check_plugin_updates()`, which performs `git ls-remote` against GitHub for
every installed plugin. That collides with the design's own NFR (*"The suite
must not require network access"*, line 478) and with the `no_network` fixture
the design specifies (lines 594–597) — which would turn the probe thread's
call into an exception in a background thread, invisible to the test that
triggered it.

`load_plugins(app)` is worse. The suite's `sys.path` fixture (item 3) inserts
the **core** `backend/` directory, so `updater.root_dir()` resolves to the
**core checkout root** and `load_plugins` loads the core tree's `plugins/*`
into the test process — registering their Flask blueprints in the shared
`sys.modules`. That is precisely the collision class AGENTS.md warns about.

**The fix.** Specify explicitly how plugin loading, the probe thread and
`PLUGINS_DIR` are neutralised for the test app — for example `PLUGINS_DIR`
pointed at an empty temporary directory, `SDCODEX_ROOT` pointed at a scratch
directory, and a documented way to skip `start_plugin_probe` — or drop the
"real request path" claim and say what is actually exercised.

---

## Major

### M1 — `_docker_client()` is not the single Docker client constructor

**Claim** (lines 299–304): *"`rebuilder._docker_client()` is the single
function that constructs the Docker SDK client."*

**False.** `backend/sdcodex/swap_helper.py:63`:

```python
    client = docker.DockerClient(base_url="unix:///var/run/docker.sock", timeout=1200)
```

`swap_helper.py` constructs its own client inline, in a different module — and
it is the module that performs the irreversible swap. `rebuilder._docker_client()`
(`rebuilder.py:299–302`) is the constructor for the **app-side rebuild thread
only** (`rebuilder.py:381` is its sole caller).

This claim is load-bearing: it closes the "Docker stubbing depth" open
question (line 145) and justifies *"no refactoring of production code to add
injection points"* (Alternative C, lines 357–359). As written, a reader would
conclude the whole Docker surface is stubbable at one point.

**The fix.** Narrow the claim to *"the only constructor on the app side"*, or
have `swap_helper` import the constructor from `rebuilder` — a two-line
structural change that does not require the refactor the design rejects.

### M2 — The frontend test target is the wrong function: `baseModelFromPath` is not the fallback chain

**Claim** (lines 313–316 and item 11, lines 688–696): *"`baseModelFromPath`
resolves a base model from a sidecar, then a safetensors header, then folder
and filename tokens, in that order."*

**False.** `app/src/lib/scan.ts:317–329` — `baseModelFromPath(path)` is a
**pure path-token matcher**. It has no sidecar knowledge and no header
knowledge; it regex-matches tokens like `flux`, `pony`, `sdxl` against the
path string and returns a label.

The actual chain is `resolveRecordBaseModel()` (`scan.ts:335–379`), which is
`async` and depends on `boundFolders()` → `getHandle()` → `lib/idb.ts`
(IndexedDB), `getDirectories()` → `lib/settings.ts` (localStorage), and
`FileSystemDirectoryHandle` objects. That is exactly the function the design's
own *"pure functions only, no DOM"* constraint (line 306) rules out.

So the stated target cannot express the precedence the design wants to pin,
and the function that does express it is excluded by the design's own
constraint. Item 11 will be written against the wrong API.

**The fix.** Re-scope item 11 to what is genuinely pure: `baseModelFromPath`
(token matching) and `baseModelFromMetadata` (metadata-key matching) as two
separate units, and state plainly that the *orchestration* of the chain
(`resolveRecordBaseModel`) is out of scope because it is File System
Access-API bound. A smaller, honest claim.

### M3 — The `no_network` fixture is specified at the wrong layer and will not do what the design claims

**Claim** (lines 594–597): *"A `no_network` autouse fixture that replaces
`requests.Session.request` and `socket.socket` with a raising stub, so any
test that accidentally reaches the network fails loudly."*

**Does not cover the actual network surface.** `api_v1.py:52` uses
module-level `requests.get(...)`, which goes through `requests.api.request` →
`Session.send`, **not** `Session.request`. `updater.py` uses `requests.get`
similarly, and `_git()` reaches the network through `subprocess.run` running
`git ls-remote` (`updater.py:182`, `:184`) — a subprocess, not a socket object
in this process.

**And it is over-broad.** Patching `socket.socket` also breaks the Flask test
client itself in some configurations and interferes with DNS resolution and
`subprocess` machinery. The fixture is simultaneously too narrow to catch
`requests.get`, `urllib` and `git ls-remote`, and too wide to avoid breaking
legitimate local machinery.

**The fix.** Either use the ecosystem-standard `pytest-socket` — which exists
for exactly this and correctly distinguishes "disable socket" from "allow
localhost" — or scope the guarantee to what it can actually guarantee: *"no
test may call an endpoint that performs I/O; outbound HTTP is blocked by
patching `requests.sessions.Session.send` and `urllib.request.urlopen", with
`git` invocations asserted against a fake `_git`."* Whichever is chosen, name
it in item 2's pinned dependencies.

### M4 — The suite has no CI-able unit, so the CI open question cannot be answered as posed

**Claim** (lines 155–157): *"CI trigger: Should the suite run on every push to
`upstream/main`, or only on release?"*

The suite's unit of work is the core tree. A CI job on `upstream/main` clones
the core repo, which has no `testing/` sibling, so it has no suite to run. A CI
job in `testing/` runs against a checkout 25 commits behind and resolves its
subject through an environment variable pointing at a *different* checkout,
which CI does not have.

Same root cause as B1, and it compounds: the design leaves the CI trigger
open *because* it left the placement unresolved, while presenting the placement
as decided. The open question is a consequence of the Blocker, not a detail
alongside it.

### M5 — `DATABASE_URL` silently wins the database URI, so the two fixtures are order-dependent

**Claim** (item 3, lines 588–593): *"An `app` fixture calling
`create_app(db_path=<tempfile>)` … An `env` fixture that sets `DATABASE_URL`
to the temp database."*

Two different variables decide two different things, and the reviewer is right
that `DATABASE_URL` wins where it matters:

- `_database_path(db_path)` (`__init__.py:19–29`): `db_path` wins over
  `DATABASE_URL`, then the default.
- `SQLALCHEMY_DATABASE_URI` (`__init__.py:134–136`): `DATABASE_URL` wins
  unconditionally — any value, not just `sqlite:///`.

Since the URI is what SQLAlchemy actually connects to, `DATABASE_URL` decides
the real database. `db_path` still steers `db_file`, which in turn decides
where the secret-key file is written (`_secret_key(db_file)`,
`__init__.py:125`).

The design's two fixtures are therefore order-dependent and only safe if
`env` is applied before `app` *and* `DATABASE_URL` points at the same
temporary file. That is not what the design says, and it is exactly the
"tests wrote to the real database" footgun the `env` fixture exists to
prevent.

**The fix.** Name the seam explicitly: the isolation guarantee comes from
`DATABASE_URL`, which is the only value that always wins. `db_path` should be
dropped from the plan rather than passed redundantly. One fixture that sets
`DATABASE_URL` to a `tmp_path` file is sufficient — and it is a genuine reuse
opportunity the design misses.

### M6 — The Compose-split test asserts properties the code does not guarantee, and one assertion is vacuous

**Claim** (item 7, lines 652–657): *"Assert that the core file contains no
`--- PLUGIN VOLUMES START ---` marker, that the override file does, that the
marker-delimited region of the override parses as valid YAML, and that the
core file is byte-identical to its committed form."*

**Three problems.**

1. **"Byte-identical to its committed form" is not a test the suite can
   perform** without shelling out to `git show HEAD:docker-compose.yml`. Given
   B1's cross-tree arrangement, the `HEAD` the suite reads is never the `HEAD`
   the developer has been editing, so this fails every time a legitimate core
   commit changes the file — and on any trailing-newline difference.

2. **The marker assertion is near-vacuous.** `updater._ensure_markers`
   (`updater.py:1051–1056`) *appends* the markers when missing, and
   `apply_volume_config` (`updater.py:1063–1121`) only ever writes the
   **override** file. "The core file contains no marker" is structurally
   guaranteed; "the override contains the marker" is guaranteed by
   `_ensure_markers`. The test asserts the implementation, not a contract.

3. **The marker-delimited region is not a YAML document.**
   `updater.py:1101–1105` writes lines like `      - ${VAR:-default}:/container`
   indented under `volumes:`/`environment:` keys that live *outside* the
   markers. Slicing the text between the markers yields a bare YAML list
   fragment. It parses, but coincidentally — and it is not the property that
   matters.

**The fix.** The valuable assertion is: *"the override file parses as valid
YAML, the plugin-tagged entries (`# [<plugin-id>]`) appear only between the
markers, and `services.sdcodex.volumes` / `.environment` contain exactly the
tagged lines."* That is a real contract, it is checkable, and it would catch a
genuine regression. Replace the byte-identity check with
`git diff --quiet -- docker-compose.yml` in the core tree, or drop it.

---

## Nit

### N1 — The "Placement Rules" section is built on a false premise, and the frontend runner question is left open against the design's own NFR

**Claim** (lines 728–783): a runner added as a `devDependency` to
`testing/app/package.json` *"would be installed into the production image"*
because the Dockerfile runs `npm ci` without `--omit=dev`.

**The premise is false.** The Dockerfile copies `app/`, not `testing/app/`:

```
COPY app/package.json app/package-lock.json ./app/
RUN cd app && npm ci --no-audit --no-fund
COPY app ./app
```

A runner in `testing/app/package.json` **never enters the image at all**. The
entire Placement Rules section — roughly 55 lines — rests on a constraint that
does not apply to the architecture the design already chose.

**And `node --test` does not run TypeScript.** It needs a type-stripping
loader (`--experimental-strip-types`) or a build step, so the claim that Node's
runner *"removes the problem outright"* is true only under a condition the
design does not state. The Verification Plan's claim that *"the frontend tests
import TypeScript modules directly through the runner's transform, so `npm run
build` is not a prerequisite"* is true of Vitest and not of `node --test`.

Related: `app/src/lib/scan.ts` imports `./civitai`, `./idb`, `./library`,
`./scanstate`, `./settings` and `./backend`. The transitive graph pulls in
`localStorage`, `indexedDB`, `fetch` and `FileSystemDirectoryHandle` types,
so `scan.ts` and `backend.ts` need DOM-ish globals stubbed **before import**,
not merely for the duration of a test. Items 11 and 12 do not mention
import-time globals at all.

**Recommendation.** Decide the runner in this design. Vitest matches the Vite 8
+ TypeScript toolchain already in `app/package.json`, and the
production-image concern evaporates once the Placement Rules section is
corrected.

### N2 — `pytest-cov` is added before the coverage decision it belongs to

**Claim** (item 2, lines 563–567): *"`pytest` and `pytest-cov`, pinned to exact
versions."*

The document says three times, carefully and correctly, that there is no
coverage **gate** (lines 88–89, 492–496), then adds the coverage **tool** in
the first implementation item, then defers the baseline to Future
Improvements (lines 526–528). Collection and gating are different things, so
this is not a contradiction of the letter — but it is the design's own
"no premature optimisation" argument being used to justify a dependency the
gate argument does not require. Given *"the suite must complete in seconds"*
(line 472) and that coverage instrumentation slows every import, this is a
small premature addition.

Either drop `pytest-cov` from item 2, or state plainly that coverage
*collection* ships in release 1 while *gating* does not.

### N3 — The plugin page-link check will pass vacuously on a fresh checkout

**Claim** (lines 361–364): *"The plugin page link check reaches into them
from `testing/`, which is a compromise."*

`.gitignore:56–57` ignores `plugins/*` with `!plugins/.gitkeep` as the only
tracked entry. In a fresh clone, `plugins/` contains **only** `.gitkeep` —
confirmed: `git ls-files plugins/` returns exactly one file.

The plugin HTML exists only in an **installed** plugin's working directory,
cloned at install time into `<root>/plugins/<id>/pages/*.html` — on whichever
machine ran the install. The check will therefore either find nothing and
pass vacuously, or check a different set of plugins than the core tree ships,
depending on which checkout happens to have them installed.

**The fix.** The check must assert its own precondition — *"`plugins/`
contains at least one installed plugin"*, or an explicit skip with a loud
warning — and it should walk the installed plugin directory rather than
assuming the core tree contains pages. Given the *"make a red result
meaningful"* goal, a vacuous pass is the worst possible outcome.

### N4 — `run_tests.sh` carries speculative tooling detail

**Claim** (item 1, lines 552–559): *"Accept `--backend-only`, `--frontend-only`
and `--plugin-only` flags so a developer can run one stage while iterating. Do
not `set -e` around the stage calls — the script must run every stage and
report all failures, not stop at the first."*

Three flags for a script that runs in seconds is the kind of detail the Zoom
Out Standard calls a weed — "run one stage" is what the underlying runners
already do (`pytest <file>`, `npm test -- <file>`). The "every stage" and
"exit with the first non-zero status" instructions are compatible, but the
wording reads as though the script might stop.

### N5 — The pipeline diagram describes a third stage that does not exist as a separate stage

**Claim** (lines 791–792): *"Backend stage: `pytest` from `testing/backend/`.
Frontend stage: the `test` script from `testing/app/`. Plugin stage:
`pytest` from `testing/backend/`."*

The plugin-link check is a pytest module in the same directory as the backend
suite (`testing/backend/tests/test_plugin_page_links.py`, per the tree at lines
220–230), so **it already runs in the backend stage**. The "three-stage"
diagram (lines 242–251) and the `--plugin-only` flag describe a stage that is
really a subset of the backend stage.

Either the plugin check moves to its own directory so `--plugin-only` is
meaningful, or the third stage drops from the diagram and the flag.

---

## Claims verified as accurate (no action required)

| Claim | Evidence |
|---|---|
| `create_app(db_path: str \| None = None)` signature | `__init__.py:120` |
| `after_request` security headers (nosniff, SAMEORIGIN, same-origin, Permissions-Policy) | `__init__.py:146–158` |
| `Cache-Control: no-store` on `/api/settings` and friends | `__init__.py:154–157` |
| `_interp` loops to a fixed point (bounded, 10 passes) | `rebuilder.py:142–149` |
| `_resolve_ports` takes six parameters (last two optional) | `rebuilder.py:608–611` |
| Four-tier port precedence | `rebuilder.py:612–652`, `MEMORY.md:38–47` |
| `POST /api/auth/bootstrap` → 403 `"users already exist"` | `api_v1.py:173–175` |
| `POST /api/auth/login` sets the session cookie | `api_v1.py:199–214` |
| Admin route → 403 non-admin, 401 anonymous | `api_v1.py:1206–1212` |
| Plugin page route form `/api/plugins/<id>/page/<slug>` | `api_v1.py:2149–2169` |
| Relative `.html` link → missing-page screen, not an error | `api_v1.py:2157–2164` |
| `app/package.json` has no `test` script | `app/package.json:6–11` |
| `backend/requirements.txt` is runtime-only | 6 runtime pins, no pytest |
| Dockerfile `npm ci` without `--omit=dev` | `Dockerfile:10` |
| Compose override marker convention | `docker-compose.override.yml:7–11`, `updater.py:1047–1048` |
| `_interp` nested default resolves innermost-first | `rebuilder.py:127–149` |
| `backend/sdcodex/rebuilder.py` is 686 lines | file is exactly 686 lines |

---

## Recommendation

1. **Resolve B1/M4 (placement) first.** The current architecture cannot
   satisfy CUJ 1 and has no CI-able unit. The likely correct answer is *suite
   in core, deployed directory untouched* — which respects every rule
   AGENTS.md actually states.
2. **Fix B2 (`create_app` side effects)** by specifying how plugin loading,
   the probe thread and `PLUGINS_DIR` are neutralised, or by dropping the
   "real request path" claim.
3. **Correct M1 and M2.** Both claims are false as written and both are
   load-bearing for the implementation plan.
4. **Re-scope M6** to a real contract, and **M3** to something that actually
   blocks `requests.get`, `urllib` and `git ls-remote`.
5. **Decide the frontend runner (N1)** and delete the Placement Rules section,
   which rests on a false premise.

Once placement is settled, this becomes a solid, small, well-targeted suite —
which is what the project needs, and what it currently lacks.
