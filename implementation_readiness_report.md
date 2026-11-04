# Stage 9 — Implementation Readiness Review

**Target:** `docs/designs/automated-test-suite.md`, **lines 541–815 only**
(the Detailed Implementation Plan, Target Files, Placement Rules, Verification
Plan, Manual Checks)
**Standard:** `resources/document_standards/implementation-readiness-standard.md`
**Reviewers:** `egm-implementation-readiness` (Pragmatic Tech Lead),
`egm-codebase-details` (Pedantic Technical Quality Auditor), `egm-style`
(Technical Copy Editor)
**GoldfishContext:** `AGENTS.md`, `MEMORY.md`, `rebuilder.py`, `__init__.py`,
plus `api_v1.py`, `auth.py`, `updater.py`, `download_manager.py`, `Dockerfile`,
`.gitignore`, the live `testing/` tree and `app/src/**`

**Provenance note.** All three Stage 9 reviewers were first dispatched on the
default model and died on the OpenCode Go **monthly** usage limit (the message
was explicit: *"No model fallback chain for egm-…"*). They were re-dispatched
on `opencode/deepseek-v4.1-flash-free` with the owner's authorisation. Persona,
standard, GoldfishContext, audit range and output contract were unchanged; only
the backing model differs from Stages 5–8. Every finding below was
independently re-verified by the orchestrator against source.

---

## Verdict

**The plan fails the Zero-Decision Rule.** Not at the margin — on every axis
the standard names. An implementer reading lines 541–815 alone must still
decide:

- which frontend runner to use (the plan says so in words),
- which versions to pin (the plan says "pinned" and gives no numbers),
- how a TypeScript test reaches the core source (never specified),
- how `import sdcodex` binds the core package rather than the stale one
  (a fixture that cannot work as described),
- which HTTP routes are under test (named as "a protected route"),
- how to create a non-admin user (no such API exists),
- how the environment is provisioned at all (no item installs anything),
- and what order to build in (no phases, and the listed order is red until
  item 13).

That is not a documentation gap. It is the implementation plan declining to be
a plan.

**Three independent reviewers, on three different lenses, converged on the same
first Blocker** — the `core_root`/`sys.path` pair — and each found it by a
different route. That convergence is the strongest signal in the whole review:
the plan's central safety promise is broken by its own default value.

**The single most important finding of this stage is not in any reviewer's
list.** It is a factual correction to a claim that Stages 5, 8 and 9 have all
repeated: **the `no_network` fixture's `requests` half actually works.** See
"Correction to earlier stages" below.

---

## Correction to earlier stages — made by the orchestrator

### C1 — `testing/` exists, is nested inside the core checkout, and is a stale tree

Stage 8 stated: *"I verified `testing/` does not exist as a sibling in this
checkout at all, and `.gitignore:12` ignores it. The design is describing an
environment that is not reproducible from the document."*

The first clause is **wrong**. Verified in this checkout:

```
testing/                     <- exists, at core/testing/
testing/.git/                <- its own repository
testing/backend/sdcodex/     <- a full package: __init__.py, rebuilder.py, …
.gitignore:12                testing/
```

`testing/` is not a **sibling** of the core checkout — it is **nested inside
it**. The design calls it a "sibling repository", which is true in the
repository sense (own `.git`) but false in the filesystem sense, and the
distinction turns out to be the whole bug. Verified stale:

```
diff testing/backend/sdcodex/rebuilder.py backend/sdcodex/rebuilder.py  -> DIFFERS
```

This does not weaken Stage 8's Blocker — it makes Stage 9's version of it
sharper and concrete rather than hypothetical. Stage 8's conclusion (placement
is wrong) stands; its *evidence* for one clause was mistaken, and the corrected
evidence produces a new, harder Blocker (RC1).

### C2 — `_resolve_ports` is Docker-free but **not** side-effect-free

Stage 8 stated `_resolve_ports` *"is **pure** given its six parameters — it
contains no Docker reference at all."* The Docker half is correct. The
purity claim is not:

```
rebuilder.py:629   _rlog("port map parse failed (…) — falling back to live binding")
rebuilder.py:644   _rlog("port change requested: … over live …")
rebuilder.py:648   _rlog("keeping live host port … for 5000/tcp")

rebuilder.py:305-312   def _rlog(msg):
                           with open(os.path.join(root_dir(), ".rebuild.log"), "a") …
```

`root_dir()` is `SDCODEX_ROOT` or the directory two levels above
`sdcodex/__init__.py` — **the core checkout**, because that is exactly what
items 3's fixtures make importable. `.rebuild.log` exists at the repo root now
(40 085 bytes). So the plan's centrepiece backend test **appends to a file in
the tree the plan declares read-only**, and `.gitignore:72` hides it from
`git status`. Stage 8's "drop the `_docker_client` monkeypatch" was right;
"pure" was not, and the consequence is a write the plan never mentions.

### C3 — the `no_network` fixture's `requests` half works

Stages 5 (M3), 8 (N1) and 9 (all three reviewers) assert in various words that
patching `requests.Session.request` will **not** catch module-level
`requests.get`, because the call path is "`requests.get` → `requests.api.request`
→ `Session.send`, not `Session.request`".

That is **false**. Verified against the installed library:

```python
inspect.getsource(requests.api.request)   # calls session.request(method=…, url=…)
=> "session.request(" in src  ->  True
```

`requests.api.request` opens a `Session` and calls **`session.request`**. A
patch on `requests.Session.request` intercepts `api_v1.py:11`'s `requests.get`
and `updater.py:28`'s calls exactly as the plan intends.

What survives from the critique is the **`socket.socket` half and the
subprocess gap**: `updater._git()` (`updater.py:91–99`) is a `subprocess.run`,
so `git ls-remote` traffic never touches a Python socket and no in-process stub
can see it. The finding should be restated as:

> The `requests` stub works. The `socket` stub does not cover `git`
> subprocesses, and `socket.socket` is used by pytest's own machinery and by
> Flask's test client. The guarantee is therefore "no in-process HTTP", and the
> `git` path must be blocked by pointing `SDCODEX_ROOT`/`PLUGINS_DIR` at empty
> scratch directories so no probe has a target — not by socket stubbing.

This error has been carried forward for three stages. It is corrected here and
should not be repeated in any fix.

---

## Consolidated root causes

71 findings (16 🔴, 35 🟡, 20 🟢) across three reviewers reduce to six causes.
The overlap is near-total: each cause was found independently by at least two
reviewers.

| # | Root cause | Reviewers | What it blocks |
|---|---|---|---|
| **RC1** | **The stale-tree guard cannot fail.** `core_root`'s `../` default resolves to `testing/`, which *contains* `backend/sdcodex/__init__.py`; the stated guard therefore passes; and the `sys.path` fixture runs after pytest has already bound the stale package. | all three | the entire false-green defence |
| **RC2** | **The suite writes into the core tree.** `_rlog` → `.rebuild.log`; `_secret_key` → `.secret_key` beside the DB; `plugins_dir()` → `os.makedirs`; `load_plugins` imports every installed plugin into the test process. | readiness, details | the NFR "never write to the core checkout" |
| **RC3** | **The frontend runner and its config are outside the allowlist.** Runner undecided; TS→core import has no mechanism; `.test.ts` under `src/` breaks `tsc -b`; `package-lock.json` unlisted. | all three | items 9–13 as a whole |
| **RC4** | **Nothing installs anything.** No venv, no `pip install -r`, no `npm ci`, no pinned versions, no interpreter named. | readiness, style | CUJ 1 ("one command") |
| **RC5** | **No phasing.** Flat 14-item list; item 1 invokes stages that do not exist until item 13. | readiness, style | the standard's Phasing requirement |
| **RC6** | **Content-level Zero-Decision violations.** "a protected route", "an admin-only route", "the expected JSON shape", "its committed form", "the documented interval", "the implementation's maximum pass count", "`plugins/<id>`". | all three | every named assertion |

**RC1 and RC2 are the same failure in two directions.** RC1 is the suite
silently reading the wrong tree; RC2 is the suite silently writing into the
right one. Together they mean the plan can neither prove it tested the code nor
prove it didn't damage it — the two things the suite exists to prove.

---

## 🔴 Blockers

### B1 — `core_root`'s default resolves to the stale tree, and the stated guard passes on it (RC1)

**Items:** 3 (573–580), 14 (722–723).

The plan says `core_root` is *"taken from the `SDCODEX_CORE_ROOT` environment
variable with a sibling-relative default of `../`"*, and *"must fail with a
clear message when the resolved path does not contain
`backend/sdcodex/__init__.py`, rather than silently falling back to
`testing/`."*

Verified, and the result is the opposite of the intent:

```
conftest will live at   core/testing/backend/
"../" resolves to       core/testing/            <- the testing repo root
guard checks            core/testing/backend/sdcodex/__init__.py  -> EXISTS
guard verdict           PASSES
```

The author's own sentence — *"rather than silently falling back to `testing/`"*
— describes precisely what the default does, and the guard cannot catch it
because **both trees are checkouts of the same repository and both contain
`backend/sdcodex/__init__.py`**. The only thing that distinguishes them is
which one is current, and the plan names no marker for that.

Item 14 repeats the wrong default (*"defaulting to the sibling directory"*), so
a fix in one place will contradict the other.

**Correction.** State the base explicitly (`Path(__file__).parents[1]` from
`testing/backend/conftest.py` is the testing root; `.parents[2]` reaches core),
default to the resolved parent, and make the guard reject the testing tree **by
identity** (`realpath(root) != realpath(testing_root)`) in addition to checking
`<root>/backend/sdcodex/__init__.py` and `<root>/VERSION`. Put both candidate
paths in the failure message. Fix item 14 in the same edit.

### B2 — the `sys.path` fixture cannot control what a module-level `import sdcodex` binds (RC1)

**Item:** 3 (581–583).

The fixture is described as *"A `sys.path` fixture that inserts the **core**
`backend/` directory so `import sdcodex` resolves to the real production
package, not to the copy inside `testing/backend/`."*

This cannot work as ordered. Pytest imports test modules during **collection,
before any fixture executes**. With `testing/backend/conftest.py` as the
conftest, prepend import mode puts `testing/backend` at the front of
`sys.path`, and `testing/backend/sdcodex/` is a complete importable package
(verified: `__init__.py`, `rebuilder.py`, `api_v1.py`, … all present). Any
`from sdcodex.rebuilder import _interp` at module scope in a test file binds
the **stale** package, and because `sdcodex` is then in `sys.modules`, every
later insertion is a no-op — including `create_app`'s own imports.

Nothing in the plan asserts *which* package was imported.

**Correction.** Put the path insertion in a `testing/conftest.py` (loaded before
`testing/backend` is on the path) or in `pytest.ini`'s `pythonpath`; add a
first test that asserts `Path(sdcodex.__file__).is_relative_to(core_root)`; and
state that `sdcodex` must not be imported at module scope unless that ordering
is guaranteed. The fixture also needs a name, a scope, an `autouse` decision
and a teardown — the style reviewer found all four missing (S1).

### B3 — `_resolve_ports` writes into the core checkout on three branches (RC2)

**Items:** 5 (615–627), 3 (env fixture, 594–596).

Verified above (C2). The plan's only isolation statement for this test is
*"`_docker_client` is monkeypatched to a fake so no daemon is contacted"* —
which is both **dead code** (`_resolve_ports` never calls it) and **irrelevant**
to the write. The `env` fixture sets only `DATABASE_URL` and `SECRET_KEY`; it
never sets `SDCODEX_ROOT`, so `root_dir()` falls through to the core checkout.

A secondary effect the plan does not mention: `SDCODEX_ROOT` also feeds
`/api/health`'s `version` field via `updater.local_core_version()`, which item 6
asserts on — so correcting the isolation changes what item 6 sees.

**Correction.** Set `SDCODEX_ROOT` to a `tmp_path` in the `env` fixture (it
fixes B3, the `.secret_key` write, and `plugins_dir()` at once), or
monkeypatch `rebuilder._rlog`. Drop the `_docker_client` patch from item 5.

### B4 — no allowed file can carry the frontend runner configuration (RC3)

**Items:** 9–13 (668–716), Placement Rules (765–783), Verification (787–796).

Item 9 says adding a `test` script and a pinned `devDependency` to
`testing/app/package.json` is *"the single place where the open question about
the frontend runner is decided"*, and *"No existing dependency, script or
version changes."* Three independent facts make that impossible:

1. **Import resolution.** The tests live in `testing/app/src/**` and must import
   core `app/src/**`. `testing/app/vite.config.ts` has no `resolve.alias`; a
   file outside the Vite root also needs `server.fs.allow`. Both are config.
2. **Type-checking.** `testing/app/package.json:8` is
   `"build": "tsc -b && vite build"`; `tsconfig.app.json` has
   `"include": ["src"]` (line 25) and `"types": ["vite/client"]` (line 7). A new
   `src/lib/categories.test.ts` is therefore type-checked by `tsc -b` with no
   test globals and no `node` types declared — **`npm run build` breaks**, and
   `testing/Dockerfile:12` runs exactly that during the deployed image build.
3. **Lockfile.** `testing/app/package-lock.json` exists and
   `testing/Dockerfile:10` runs `npm ci`, which **fails** when the manifest and
   lockfile disagree. Adding a `devDependency` without regenerating the
   lockfile breaks the image before the placement argument even applies.

And colocation is actively hostile: `testing/app/src/lib/` already contains
`categories.ts`, `scan.ts`, `backend.ts`, and `src/components/fanIcon.tsx` —
**same basenames as the modules under test**. A test placed beside them that
imports `./categories` binds the stale copy, which is the exact opposite of the
requirement every one of items 10–13 restates.

**Correction.** Decision plus four files: pick Vitest, pin it, add
`testing/app/vitest.config.ts` with a `resolve.alias` keyed to
`SDCODEX_CORE_ROOT` and a `server.fs.allow` entry; add `tsconfig.test.json` (or
`"exclude": ["src/**/*.test.ts"]` in `tsconfig.app.json`); add
`testing/app/package-lock.json` (Modify); and state how test globals and `node`
types are provided. All four belong in the Target Files list.

### B5 — the dependency set is delegated, not decided (RC4)

**Items:** 2 (561–567), 9 (671–675).

Item 2: *"`pytest` and `pytest-cov`, pinned to **exact versions**."* Item 9:
*"Add the chosen runner to `devDependencies`, **pinned**."* No version number
appears anywhere in the plan. "Selecting a dependency" is the first example the
Zero-Decision Rule gives. The implementer cannot write `requirements-test.txt`
at all without choosing pytest 7 vs 8, a `pytest-cov` version, and a Vitest
major.

Item 9 also contradicts itself on delivery: the Placement Rules offer `npx`
(no manifest entry) while item 9 says "add to `devDependencies`, pinned" — and
`npx` reintroduces a network fetch the NFR forbids.

There is also a trap the plan does not defuse: `testing/backend/requirements.txt`
**already exists** and differs from core by exactly one line (it omits
`waitress==3.0.2`). Item 2 says production dependencies are *"read from the
core `backend/requirements.txt` at run time"*, which would silently invite the
stale file instead.

**Correction.** Name the pins, name the file that holds them, state explicitly
that `testing/backend/requirements.txt` is not the dependency source, and
delete the `npx` option.

### B6 — nothing provisions the environment the suite runs in (RC4)

**Items:** 1–3; Verification (790–796).

`run_tests.sh` *"resolves the repository root … runs the backend suite, then the
frontend suite, then the plugin page-link check"*. It never says:

- **which interpreter** runs pytest. The project convention is `backend/.venv`,
  created by `start.sh` — but that venv holds **core** dependencies and the
  test requirements live under `testing/backend/`. A second venv would be
  created at a path no allowlist entry covers.
- **who installs** `testing/backend/requirements-test.txt`.
- **what** *"production dependencies are read from … at run time"* executes.
  Nothing in pytest reads another requirements file; the only executable form is
  `pip install -r`, and no item performs it. On a clean machine `import flask`
  fails and the failure is attributed to the tests.
- **how** the frontend stage gets `node_modules`, and whether that is a
  prerequisite.

CUJ 1 is "one command". The plan contains no setup half of it.

**Correction.** Add a bootstrap item (or an explicit Preconditions block) with
the literal commands — venv path, `pip install -r`, `npm ci` with a working
directory — plus the interpreter name used by the entry point.

### B7 — no phasing or checkpoints, and the listed order cannot leave the repo green (RC5)

**Whole plan (541–815).**

The standard requires phases that each leave the codebase *"stable, buildable,
and testable"*. The plan is a flat list numbered by **file**, not by build
order, and the order it implies is red for twelve of fourteen items:

- item 1 creates `run_tests.sh` invoking frontend and plugin stages that do not
  exist until items 8–13 — every run in between fails on missing paths;
- item 3 creates the `conftest.py` whose `app` fixture cannot work until item
  9's runner/config decision exists;
- items 9–13 cannot be green until B4 is resolved.

**Correction — the phasing that satisfies the standard:**

| Phase | Contents | Green when |
|---|---|---|
| **P0** harness | `run_tests.sh` with one smoke test asserting `sdcodex.__file__` is under `core_root`; the isolation fixtures (`SDCODEX_CORE_ROOT` explicit, `SDCODEX_ROOT`, `PLUGINS_DIR`, `DATABASE_URL`, `SECRET_KEY`, `SDCODEX_SECRET_FILE`) | the entry point runs and proves it bound the core tree |
| **P1** backend pure | `_interp`, `_resolve_ports` | pure-function suite green with no writes outside `tmp_path` |
| **P2** backend HTTP | health, auth guards, cache headers | app fixture green with no plugins, no probe, no workers |
| **P3** static checks | compose split, plugin page links, each with a loud skip | green or loudly skipped on a fresh checkout |
| **P4** frontend | only after B4's four config files are in the allowlist | `npm test` and `npm run build` both green |

The plan names none of this, so the implementer must decide whether to build
red-first or reorder — a design decision the standard forbids leaving open.

---

## 🟡 Major

### M1 — item 5's "structural invariant" contradicts `_resolve_ports`' own precedence rule

**Item 5 (623–626).** The plan: *"a live port is never replaced by `5000` when
a live binding was supplied."*

Verified false as stated. `rebuilder.py:634–645`: when `file_changed` is true
(compose port present, `file_port != startup_port`, `env_mtime > started_at`),
the function returns `wanted` — **discarding `live_port`** — before the
`if live_port is not None` branch is ever reached. If `.env` is edited to 5000
while the container runs on 5001, the result is `{"5000/tcp": 5000}`.

That is *intended* (`rebuilder.py:618–620` — *"a fresh `.env` edit must not be
discarded in favor of the old live binding"*). The test as written would assert
against the code's documented behaviour.

**Correction.** Restate as *"the live binding is preserved on every path except
the affirmative post-start `.env` edit branch"*, and add a case asserting that
branch replaces 5001 with 5000.

### M2 — item 5's inputs must be post-interpolation, or they test the wrong branch

**Item 5.** Item 3/5 does not state the form of `port_specs`. `_load_service`
interpolates ports before `_resolve_ports` sees them
(`rebuilder.py:203–204`). Passing raw `"${SDCODEX_PORT:-${PORT:-5000}}:5000"`
exercises the `int()` failure branch (`rebuilder.py:626–630`), not the scenario
under test.

**Correction.** State that every case's `port_specs` is the post-`_interp`
string, and give each case's literal value.

### M3 — item 4's `_interp` cases include one assertion the code contradicts and one that is unobservable

**Item 4 (599–613).**

Verified against `rebuilder.py:127–149`:

- *"A reference cycle terminates rather than looping, **bounded by the
  implementation's maximum pass count**."* The cap is a literal `10`
  (`rebuilder.py:145`) and exposes no count. For a two-variable cycle the
  returned string depends on the **parity of ten passes**; the plan gives no
  expected value, so the assertion is either untestable or a guess that breaks
  if the cap moves.
- *"A variable name containing `$`, `{` or `}` is not substituted."* True for
  `${A$B}` (the class is `[^${}:]+`). **False** for `${A${B}}`, where the inner
  `${B}` is substituted first and the outer then resolves to the empty string.
  The wording covers both inputs and asserts opposite outcomes.
- The plan also omits the **third** regex alternative — bare `$VAR`
  (`rebuilder.py:127`, group 3) — and the fact that `:` is also excluded from
  names.

**Correction.** Give the literal inputs and expected outputs; write "10 passes";
add the `$VAR` case; add `:` to the excluded characters.

### M4 — item 7 assumes an override file that does not exist, and the marker format is wrong

**Item 7 (648–656).**

`docker-compose.override.yml` is git-ignored (`.gitignore:36`) and only produced
by `updater.apply_volume_config` from `OVERRIDE_SKELETON`. A fresh clone has
none, so *"the override file does contain the marker"* raises
`FileNotFoundError`. The plan gives no skip policy.

The marker format is also mis-stated. Verified:

```
updater.py:1047   VOL_START = "      # --- PLUGIN VOLUMES START ---"
updater.py:1048   ENV_START = "      # --- PLUGIN ENV START ---"
```

Six-space indent, comment lines, and **no END marker at all** (zero `END`
constants in `updater.py`). The volume region is delimited only by the
following `    environment:` key. The plan's *"marker-delimited region … parses
as valid YAML"* therefore slices a bare list fragment that is not independently
parseable — the same defect Stage 8 flagged, now confirmed at the constant
level.

**Correction.** Import `updater.VOL_START` / `ENV_START` / `OVERRIDE_SKELETON`
instead of hard-coding text; define the region as `VOL_START` … the next
`    environment:` line; assert against the skeleton and skip loudly when the
file is absent. Keep Stage 8's property list (whole-file YAML validity, tags
only between markers, tagged lines present in the parsed service, no tags in
`docker-compose.yml`).

### M5 — item 7's byte-identity assertion has no mechanism and fails during normal development

**Item 7 (655–656).** *"the core file is byte-identical to its committed
form"* names no baseline, no command, and no policy for a dirty working tree —
which is the **normal** state of the tree the suite is meant to be run against
(CUJ 1 is a developer editing core).

**Correction.** Name the comparison (`git -C <core_root> diff --quiet --
docker-compose.yml`, expecting exit 0 against `HEAD` of the tested checkout)
and decide whether an intentional edit fails or skips. Note this assertion
also only becomes meaningful once placement is settled (Stage 8's dependency on
its B1).

### M6 — the `app`/`env` fixtures' scope, return shape and ordering are undecided, and the ordering is load-bearing

**Items:** 3 (586–596), 6 (629–646).

Four undecided things that change every test signature:

1. **Return shape.** *"yielding the Flask app and its `test_client()`"* — tuple,
   two fixtures, or an object? Item 6's tests assume a client whose cookies
   persist across requests, which holds only if one client object is shared.
2. **Ordering.** `create_app` gives `DATABASE_URL` unconditional precedence over
   `db_path` (`__init__.py:134–136`), while `db_path` still decides where
   `_secret_key` writes (`__init__.py:122–125`). So `app` **must** depend on
   `env`, and both must resolve to the *same* `tmp_path` file. The plan never
   says so — a developer's shell `DATABASE_URL` silently wins.
3. **Scope.** Never stated, and observable: `auth._attempts` is module-level
   rate-limit state (`auth.py:44`), `download_manager` is a process singleton
   whose app is rebound by each `create_app`, and `_PRAGMAS_INSTALLED` is
   one-shot. A session-scoped app cannot re-run the pragma listener; a
   function-scoped one makes the bootstrap test order-dependent. A
   session-scoped fixture also **cannot** request function-scoped `tmp_path`
   (pytest raises `ScopeMismatch`) — so the spec's "one database per session"
   (lines 261–264) and item 3's `tmp_path` are in direct conflict.
4. **Teardown.** No instruction for the daemon threads `create_app` starts.

**Correction.** One name per object, one declared return shape, an explicit
scope, `tmp_path_factory.mktemp(...)` for a session-scoped DB, and
`DATABASE_URL = f"sqlite:///{same db_file}"` using the identical path.

### M7 — item 6 names no route, no guard idiom, and no way to be a non-admin

**Item 6 (629–646).** The plan asserts *"a protected route returns 401"* and
*"an admin-only route returns 403 for a non-admin and 401 for an anonymous
caller"* — naming neither route and no expected body.

Verified: `GET /api/health` returns `{"ok": true, "app": "sdcodex", "backend":
true, "version": updater_mod.local_core_version()}` (`api_v1.py:131–135`).
`_require_user()` is at `api_v1.py:122`; `_admin_or_401()` at `:1206` and
returns **exactly** the 401/403 split the plan wants. The `no-store` prefix
tuple is `("/api/auth", "/api/profile", "/api/mcp", "/api/settings",
"/api/oidc")` (`__init__.py:154–157`) — so the plan's *"a path under
`/api/settings`"* **under-selects**, and *"a path outside that set"* has no
antecedent.

The harder gap: **there is no API that creates a non-admin user.** Verified —
zero `@api_v1.post("/users…")` routes; `POST /api/auth/bootstrap` always sets
`is_admin=True` and refuses a second call. A non-admin can only be created by
inserting a `User` row through `db.session` inside an app context, with
`password_hash=auth.hash_password(...)` (`auth.py:51`), then minting a session
with `auth.create_session(user.id)` (`auth.py:232`) under cookie
`sdcodex_session` (`auth.py:36`). The plan prescribes none of it.

**Correction.** Name `GET /api/health`, `GET /api/settings` (protected),
`GET /api/updates/check` or `/api/mcp/settings` (admin, 403 before any network
call); give the literal JSON bodies; and spell out the direct-DB non-admin
setup including the cookie name.

### M8 — item 11's four cases span three functions, one of them private

**Item 11 (688–696).** The plan asks to *"Assert the precedence order of
`baseModelFromPath`: the sidecar value wins, then the safetensors header, then
folder and filename tokens."*

`baseModelFromPath(path: string)` (`scan.ts:317–329`) reads no sidecar and no
header — it is a path-token matcher. The precedence lives in the **async**
`resolveRecordBaseModel` (`scan.ts:335–379`), which needs `boundFolders` →
IndexedDB and a `FileSystemDirectoryHandle` tree; the sidecar half is the
**private** `baseModelFromSidecar` (`scan.ts:150`); the header half is the
exported `baseModelFromMetadata` (`scan.ts:66`).

So item 11's four assertions require three functions, one private and one
async-I/O-bound, plus a mock directory handle. The plan prescribes none of it
and never says whether the item is a `baseModelFromPath` unit test, an
`inferBaseModel` unit test, or an integration test of the chain.

**Correction.** Split into two units — `baseModelFromPath` (path tokens) and
`baseModelFromMetadata` (header keys), both already exported and pure — and
either drop the sidecar precedence to the manual list or add the one-line
`export` to `baseModelFromSidecar`, naming it as a production change in
Non-Goals.

### M9 — item 9's "only line that differs" is false in two independent ways

**Items:** 9 (671–675), 13 (708–716), Verification (787–789).

The plan: *"The script body is the only line that differs between the Vitest and
Node-native choices"* and *"The frontend tests import TypeScript modules
directly through the runner's transform, so `npm run build` is not a
prerequisite."*

Verified against `testing/app/package.json`: `"type": "module"` (line 5), no
`test` script, `build: "tsc -b && vite build"`. Consequences:

- **Node 20 cannot import `.ts` at all** (type stripping is 22.6+ behind a flag,
  23.6+ by default), and CUJ 1's baseline is Node 20+ (line 96). Under ESM,
  `node --test lib/x.test.ts` fails on the extension.
- **No Node version strips JSX**, so `fanIcon.tsx` (item 13) is impossible
  without a transform regardless.
- The Verification Plan's claim is true of Vitest and **false** of `node --test`
  without the flag — i.e. the verification section assumes an outcome item 9
  leaves open.

**Correction.** Fix the runner to Vitest and say so; or scope the Node-native
option to plain `.js` and remove items 11–13 from it. Raise the Node baseline
if type stripping is being relied on. Either way, B4's config files still apply.

### M10 — item 13's target is not a pure function and has no reachable seam

**Item 13 (711–716).** The plan asserts alias resolution, underscore→hyphen
normalisation, single-code-point rendering and plugin-initial fallback — and
uses the word *"renders"*.

Verified: `ICON_ALIASES` (`fanIcon.tsx:4`) and `ICON_PATHS` (`:50`) are
**module-private**; only `FanIcon` (`:80`) is exported; the underscore rule
(`raw.replaceAll('_','-')`) is inside the component body. Asserting alias
resolution therefore needs either a renderer (excluded by the design's own "no
DOM" constraint) or an export change (excluded by Non-Goals).

**Correction.** Either drop item 13 to the manual checks, or extract
`resolveIcon(icon, name) → {kind, glyph}` as an exported pure function and test
that. The second is a few lines in `fanIcon.tsx`, is the one behaviour here with
a real recorded incident (`MEMORY.md:178–195`), and should be named in
Non-Goals as an intentional production change rather than left implicit.

### M11 — items 10–13's import requirement is restated four times and specified zero times

**Items:** 10 (684–686), 11 (696), 12 (705–706), 13 (715–716).

Each item carries a near-verbatim *"the import path must resolve to the
**core** `app/src/…`, not to the copy in `testing/app/src/…`"* and none gives
an import specifier or names the mechanism. Because each test file is colocated
with a stale same-named module (verified: `categories.ts`, `scan.ts`,
`backend.ts`, `fanIcon.tsx` all exist in the testing tree), the default
resolution produces the opposite of the requirement.

**Correction.** One statement of the mechanism (B4's alias keyed to
`SDCODEX_CORE_ROOT`), one literal specifier per file, and delete the four
duplicate sentences.

### M12 — `run_tests.sh`'s mechanics are undecided, and two of its three stages are the same command

**Items:** 1 (549–559), Verification (790–796).

- **Stage partitioning.** All five pytest modules live in
  `testing/backend/tests/`, including the plugin check (item 8). A bare
  `pytest` runs both "stages", so `--backend-only` and `--plugin-only` cannot be
  distinguished — and the Verification Plan does specify the same `pytest`
  invocation for both.
- **Output capture.** *"Print a combined summary naming the failing stage and
  its output"* while not stopping early needs a decision: `tee` to where? No
  artefact directory is allowlisted.
- **Cross-process root.** The `core_root`/`frontend_root` fixtures are
  process-local and **cannot** hand the core path to the Node stage. Something
  must export `SDCODEX_CORE_ROOT` for the TS test to read; the plan never says
  it, and the `frontend_root` fixture is therefore inert.
- **Multiple failures.** *"Exit with the first non-zero status"* is ambiguous
  once all stages run. The style reviewer's one-sentence fix is correct: exit
  with the status of the first failing stage **in run order**, after all stages
  complete.

**Correction.** Name the invocations
(`pytest tests/ --ignore=tests/test_plugin_page_links.py` vs
`pytest tests/test_plugin_page_links.py`), name the artefact directory, and
state that `run_tests.sh` exports `SDCODEX_CORE_ROOT` to the Node stage. Note
this whole class of problem is a symptom of Stage 8's placement Blocker, not an
independent defect.

### M13 — the target-scope preamble contradicts itself and the file list is incomplete

**Preamble (543–547).** *"Every file below lives in the `testing/` sibling
repository. No file in the core checkout is created, modified or deleted by
this plan, with one exception noted in item 12."*

Item 12 is `testing/app/src/lib/backend.test.ts` — it contains no core-file
exception, and no item in 1–14 modifies the core checkout. The one sentence
that defines the write boundary points at nothing, so a write allowlist cannot
be derived from it.

The list also omits files the plan's own steps require (verified present or
required): `testing/app/package-lock.json` (B4), the runner config and
`tsconfig.test.json` (B4), `testing/backend/pytest.ini` (needed for
`pythonpath`/`testpaths`), and generated output (`__pycache__`, `.pytest_cache`,
`node_modules`, coverage data).

The **path base is also never declared** — paths are written
`testing/run_tests.sh` while the intro says the files live *inside* `testing/`,
which read literally creates `testing/testing/run_tests.sh`.

**Correction.** Delete or correct the item-12 clause; declare the base once
("relative to the core checkout root; inside the `testing` repository drop the
`testing/` prefix"); add the four missing files; add the generated-output globs.

---

## 🟢 Nits

- **N1 — coverage is added but never invoked.** `pytest-cov` is pinned in item
  2 and the Verification Plan says coverage *"is collected and reported"*, but
  no item supplies `--cov`, names the source, picks a report format or an output
  path. As written, nothing produces a number. Either give the literal command
  or drop both. (Stage 8 reached the same conclusion from the timing angle.)
- **N2 — item 6's `Permissions-Policy` assertion is a tautology.** *"matching the
  `after_request` hook"* makes the expected value whatever the implementation
  emits, while the other three headers get literal values. The literal is
  `camera=(), microphone=(), geolocation=()` (`__init__.py:152–153`).
- **N3 — item 8's link grammar omits the query form the project actually uses.**
  Routed page links carry query parameters
  (`/api/plugins/gallery/page/gallery?album=<rel>`, per `AGENTS.md`). The rule
  does not say whether a query passes, and *"internal"* / *"points at another
  page"* are never defined — is `/static/x.png` internal? is `tasks.html#top` a
  page link?
- **N4 — item 8's slug should be validated against the route's own grammar.**
  `_PAGE_RE = ^[A-Za-z0-9][A-Za-z0-9_-]*$` (`api_v1.py:1788`) filters both
  `plugin_id` and `name`, and the route then requires `pages/<name>.html`. A
  link to `/page/tasks.html` still renders the missing-page screen, so
  "uses the full routed form" is not the whole contract. Have the checker reuse
  `api_v1._PAGE_RE` and assert the file exists. (**This is the one place
  item 8 is salvageable** — it needs `updater.list_installed()` for the id
  mapping per Stage 8's B4, plus this slug check.)
- **N5 — dangling and uncalibrated phrases.** *"the documented interval"* (item
  12) is documented nowhere — the value is `NEGATIVE_TTL_MS = 2_000`
  (`backend.ts:10`). *"the implementation's maximum pass count"* — it is 10.
  *"a 9-scenario simulation"*, *"the nine documented scenarios"* — not in this
  document. *"the only command a developer runs"* — the plan's own verification
  also requires lint, installs and a build.
- **N6 — purpose announcements inside file items.** *"The last assertion is what
  catches a runtime write into a tracked file."*, *"This is what stops a
  developer's shell environment from redirecting a test at a real database."*,
  *"the two cases are distinct and must not be conflated"*. These announce
  conclusions instead of stating steps; move them to the spec half or delete.
- **N7 — drafting commentary in the plan.** *"the single place where the open
  question … is decided"*, *"worth surfacing rather than deciding silently"*,
  *"the brief did not raise it"*, *"second-order effect"*. These discuss the
  document, not the work. (The underlying undecided choice is B4, already
  reported.)
- **N8 — Terminology drift within 275 lines.** The subject tree is called "core
  checkout", "core tree", "core `backend/`", "core's"; the third stage is
  "plugin page-link check", "plugin checks", "Plugin stage"; the temp database is
  "the temp database", "The temp path", "a pytest `tmp_path`"; and the
  Verification Plan's stage names do not match item 1's. Pick one term per
  concept. The stage-name drift is the consequential one, because it is what
  makes M12's duplicate command invisible.
- **N9 — `_interp` is named without its signature while `_resolve_ports` gets
  the full one** (602 vs 618–619). One convention.
- **N10 — the pipeline diagram and the entry-point invocation.** Stage 5 N4 and
  Stage 7 already recorded the four-column/three-box diagram and the "from
  anywhere" vs "script's own location" conflict. Both still present.
- **N11 — "the deployment is inert" is argued as two independent ways and is
  one guarantee restated.** The Placement Rules' second argument concedes the
  tree *is* visible (*"the deployed instance **does** see `app/src/`"*) and then
  re-asserts inertness by another route. State the one guarantee with its
  mechanism (`dist/` is what is served). Note this argument is also **false for
  the build** (B4.2), so the section's conclusion cannot survive even as a
  restatement.
- **N12 — the Manual Checks are subjects, not checks.** Each bullet names a
  behaviour with no action, no expected observation and no permitted target;
  *"This needs a live daemon and mutates containers"* is a caveat with no
  instruction. Convert each to command-or-action → expected result → permitted
  environment.

---

## What this stage adds to Stages 5–8

Stages 5–8 established that the design's **placement, targets and framing** are
wrong. This stage establishes that **the plan cannot be executed even if those
were fixed**:

1. **The false-green guard is a no-op**, and provably so — `../` reaches the
   stale tree, which contains the marker the guard looks for (B1, B2).
2. **`_resolve_ports` writes into the core checkout.** The reviewer that
   established it had no Docker dependency mistook "no Docker" for "pure"
   (B3, C2).
3. **`.test.ts` under `src/` breaks `npm run build`**, and
  `testing/Dockerfile:12` runs it — so the Placement Rules' "inert" conclusion
   is false in the one sense that matters (B4).
4. **The marker format is six-space comments with no END marker**, so the
   "marker-delimited region parses as YAML" assertion slices a fragment that
   cannot parse (M4).
5. **There is no users API**, so item 6's 403-for-non-admin case needs
   direct-DB row insertion, which the plan never mentions (M7).
6. **The `core_root`/`sys.path` pair was found independently by all three
   reviewers** on three different lenses — the strongest signal in the review.
7. **And correction C3:** the `no_network` fixture's `requests` half **works**.
   Three stages have asserted the opposite. The surviving complaint is narrower
   — `git` is a subprocess, so the guarantee must be "no in-process HTTP", with
   empty `SDCODEX_ROOT`/`PLUGINS_DIR` doing the real work.

---

## Recommended sequence

1. **Fix the tree binding first (B1, B2).** Explicit base, identity-based guard,
   conftest at the testing root, and a test that asserts which `sdcodex` was
   imported. Nothing else in the backend suite is trustworthy until this holds.
2. **Isolate writes (B3).** `SDCODEX_ROOT` into `tmp_path`; drop the
   `_docker_client` patch from item 5; note the `/api/health` version coupling.
3. **Decide the frontend runner and list its config files (B4, B9).** Vitest,
   pinned; `vitest.config.ts` with the alias and `fs.allow`;
   `tsconfig.test.json`; `package-lock.json` regenerated; two pure units
   per item 11; item 13 either dropped or `resolveIcon` extracted.
4. **Pin and provision (B5, B6).** Exact versions, the file that holds them, the
   venv, the install commands, the interpreter.
5. **Phase it (B7).** P0 harness → P1 pure → P2 HTTP → P3 static → P4 frontend,
   each with a verification command that closes it.
6. **Then the content pass (M1–M13, N1–N12).** Name every route, symbol, input
   and expected output; fix the preamble and path base; delete the duplicated
   import sentences and the drafting commentary; unify terminology.
7. **Then revisit Stage 8's B1 (placement).** Every finding above is stated in
   the current `testing/` architecture. If placement moves into core, roughly
   half of B1/B2/B4/B6/M11/M12 dissolve — but B3, B5, B7, M1–M7 and M13 survive
   the move unchanged, so the plan needs this pass either way.

**The plan's instincts remain sound and should survive.** It wants pure-function
tests, existing seams, no Docker, no browser, no production refactor. Every
finding above corrects *where those tests live and what they are allowed to
assume* — not whether the idea is right.

---

*Drafted with EGM — Implementation Readiness (Stage 9). Reviewers:
`egm-implementation-readiness`, `egm-codebase-details`, `egm-style` on
`opencode/deepseek-v4.1-flash-free` (Go monthly limit exhausted). Report
written and all source claims re-verified by the orchestrator.*
