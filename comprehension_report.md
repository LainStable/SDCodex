# Stage 6 — Comprehension Test

**Target:** `docs/designs/automated-test-suite.md` (lines 1–815, full file)
**Reviewer:** `egm-comprehension` (Naive Reader)
**Context:** none — this stage reads the document alone, which is the point

---

## What this proposes

The document proposes adding the project's first automated test suite for
SDCodex. The suite is split into a Python backend suite (pytest) that imports
the real Flask app through its existing app factory, a TypeScript frontend
suite that exercises pure helper functions, and a static check that scans
plugin HTML pages for broken relative links — all driven by a single
`run_tests.sh` entry point. It deliberately does **not** use Docker, a
browser, or any production-code refactoring: the tests assert on pure
functions and HTTP handlers using seams that already exist. The suite is
placed in a sibling `testing/` Git working tree rather than in the core
repository, so that the deployed test environment (which shares the same
upstream remote and is 25 commits behind) is never edited and never runs the
suite itself.

## How the existing system works, per this document

Per the document, the backend is a Flask application exposing
`create_app(db_path)` so tests can spin up an isolated instance against a temp
SQLite file, and `backend/sdcodex/rebuilder.py` contains `_interp()` (a pure
Compose-variable interpolator) and `_resolve_ports()` (a five-input function
that implements four-tier host-port precedence) — both reachable without a
Docker daemon, with only `rebuilder._docker_client()` needing to be
monkeypatched. The frontend is Vite/React/TypeScript whose fallible behaviour
lives in a handful of pure helpers (`lib/categories.ts`, `lib/scan.ts`,
`lib/backend.ts`, `components/fanIcon.tsx`). Docker Compose responsibilities
are split by convention between a pristine `docker-compose.yml` and a
`docker-compose.override.yml` holding plugin-owned blocks delimited by
`--- PLUGIN VOLUMES START ---` / `--- PLUGIN ENV START ---` markers, and plugin
pages are served as iframes at `/api/plugins/<plugin-id>/page/<page-slug>` — so
a relative `.html` link inside plugin HTML silently becomes an invalid page
slug. The document also claims the project currently has essentially no test
infrastructure (one plugin ships a pytest suite, per an in-document
correction).

---

## Findings

### 1. Severity: Major
**Affected Scope:** "Where the suite lives" (lines 166–207), especially
172–180 and 184–189; CUJ 5 (129–136); Non-Functional "Security and privacy"
(455)

**Discrepancy Description & Rationale:** The document's central placement
argument rests on a distinction a reader cannot resolve, and it undermines the
"writes only inside `testing/`" rule. The text says the suite *"writes only
inside `testing/`, and never inside the deployed application tree that the
container serves"* — but the Detailed Plan (items 1–13) places the suite's own
files (`run_tests.sh`, `backend/tests/`, `backend/conftest.py`,
`testing/app/src/lib/*.test.ts`) **inside** that deployed application tree,
and item 9 modifies `testing/app/package.json`, which the document itself
says is *"read by the image build"*. The Placement Rules section (728–783)
acknowledges the tension and argues the files are "inert" — but that is an
argument about the *runtime* not seeing them, not about the *rule* forbidding
writes there. The document gives at least three different formulations of the
rule (*"additions to the `testing/` tree and nothing else"*, *"never inside the
deployed application tree"*, *"The frontend test files are **the only**
additions to `testing/app/`"*), and a reader cannot state precisely which
files may be written where.

### 2. Severity: Major
**Affected Scope:** "Where the suite lives" (166–184); "The rule it protects"
(184–189); "The hazard it creates" (191–207)

**Discrepancy Description & Rationale:** The document never explains **who**
writes to the `testing/` tree, or where the suite's author commits changes.
Because `testing/` is a working tree of the same repository with the same
`origin` remote, a commit made there is a commit to the project's history —
and the document itself says *"a `git pull` in `testing/` moves the deployed
instance forward"*. So the document simultaneously (a) forbids the suite from
running against `testing/`, (b) requires the suite's files to be committed
into `testing/`, and (c) warns that commits there move the deployment
forward. A contributor cannot answer *"how do I get my test files into
`testing/` without violating the untouched-deployment rule, and does committing
them advance the deployed instance?"* The post-task commit convention is
mentioned as being in `AGENTS.md` (line 505) but never explained inline or
linked.

### 3. Severity: Major
**Affected Scope:** Lines 197–205 (*"The suite reads the **core** tree as its
subject under test"*); `core_root` fixture (573–580); all frontend test items
(677–716)

**Discrepancy Description & Rationale:** The design's most consequential
architectural decision — the suite tests the core checkout, not the tree it
lives in — is stated, but its *mechanism* is left vague. The document says
*"the fixtures resolve the core checkout by path and import from there"* and
*"the import path must resolve to the **core**
`app/src/lib/categories.ts`"*, but never explains how a TypeScript import in
`testing/app/src/lib/categories.test.ts` resolves to a file in a **different
directory tree** — `../<core>/app/src/lib/categories.ts` is not something a
bundler or the TypeScript resolver does by default. No alias, `tsconfig` path
mapping, `vite.config` change, symlink, or explicit-path invocation is
specified. Likewise the `sys.path` fixture is described as inserting the core
`backend/` directory, but `conftest.py` lives in `testing/backend/`, so the
resolution base needs stating. And item 2 says production dependencies are
"read from the core `backend/requirements.txt` at run time" without saying
how — a `pip install -r` pointed outside the tree, a `PYTHONPATH`, a copied
file? These are the load-bearing details of the plan and are exactly the ones
a reader cannot reconstruct.

### 4. Severity: Major
**Affected Scope:** "Open Questions" (140–161); "The frontend suite"
(306–327); item 9 (668–675); "Placement Rules" (728–783); Verification Plan
(785–801)

**Discrepancy Description & Rationale:** Four substantive questions are left
open — implementation language, Docker stubbing depth, frontend runner, CI
trigger — while a complete-looking 14-item implementation plan sits beside
them. The "Docker stubbing depth" question is answered in prose in the
Technical Plan (*"the client is stubbed, the container-inspection logic is
exercised against fake container objects"*) but never removed from the Open
Questions list, so a reader cannot tell whether the answer is settled. The
frontend runner is genuinely open, yet items 9–13 specify test files, an
import-resolution requirement and lint steps that all differ depending on the
answer, and the Verification Plan says *"Frontend stage: the `test` script
from `testing/app/`"* without saying what that script is. Its claim that the
frontend tests *"import TypeScript modules directly through the runner's
transform"* and that *"`npm run build` is not a prerequisite"* is not true of
Node's built-in runner without a transform step — so the document's own open
question invalidates its verification statement.

### 5. Severity: Major
**Affected Scope:** "The backend suite: real app, injected seams" (258–304);
item 6 `test_api_health.py` (629–646)

**Discrepancy Description & Rationale:** The HTTP-level tests name specific
behaviours a naive reader has no way to place in the application: the exact
security-header set, the `Cache-Control: no-store` rule applying to *"a path
under `/api/settings`"* (never stated — all `/api/settings/*`, or only
`/api/settings` itself?), the `{"error": "unauthorized"}` body, the
`users already exist` 403 body on bootstrap, and the 403-for-non-admin versus
401-for-anonymous distinction. The document refers to *"the `after_request`
security-header hook"* but never lists the header set except in the plan, and
never says **where** the admin-only route is. Most importantly it never says
**how a test authenticates as an admin or a non-admin user** — the
bootstrap-then-login flow is mentioned for login but not for role assignment.
A reader who wants to write `test_api_health.py` must read the source to answer
all of these.

### 6. Severity: Major
**Affected Scope:** "The backend suite" (283–291); item 5
`test_rebuilder_ports.py` (615–627); CUJ 2 (102–108); "Future Improvements"
(533–537)

**Discrepancy Description & Rationale:** The nine port scenarios are the
centrepiece of the document — they are the thing the suite exists to pin — yet
they are only ever **named**, never **stated**. The reader gets a list (lines
620–623): *"post-start `.env` edit, stale-`.env` shell run, consistent custom
port, the default, a manual `docker run -p`, a missing `.env`, a garbage
`.env`, a missing self-lookup, and a port-preserving plugin rewrite"*. None
has an input or an expected output, and the four-tier precedence that orders
them is never enumerated either — the document says only that
`_resolve_ports()` *"implements four-tier port precedence"* (line 44). The
document states the scenarios exist *"only as prose"* in the project record
(`MEMORY.md`) but does not reproduce that prose. The suite's central test data
is therefore entirely external, and the difference between a design that can
be implemented and one that must be reverse-engineered from `MEMORY.md` and
`rebuilder.py`.

### 7. Severity: Major
**Affected Scope:** Lines 302–304; item 5 (line 627)

**Discrepancy Description & Rationale:** `_resolve_ports()` takes a
`live_port` parameter, so the port logic itself needs no Docker. But the
document also claims the *container-inspection* logic is exercised against
fake container objects, while stating (293–297) that the Docker-dependent
half of the rebuild (`_rebuild_container()`, the blue-green swap) *"is not unit
tested"*. These two statements are in tension: what exactly is inspected
against fakes, and which function performs that inspection? The document never
identifies the inspection call site, so the fake object's required surface
(*"exposing only the calls the code under test makes"*) cannot be specified.
The reader is also unsure whether `_docker_client()` is called at all during
`_resolve_ports()`.

### 8. Severity: Major
**Affected Scope:** Throughout — "the project record" (45, 52–55, 348,
500–503); "the recorded rebuild flaw" (371); "the project record shows the
system is being stabilised" (409); "project rules" (390, 398)

**Discrepancy Description & Rationale:** Much of the document's authority
rests on "the project record", "the project rules", "the standing project
rules" and "the manual procedure that already exists in `MEMORY.md`" — all
referenced as external, unlinked documents rather than defined inline. The
never-modify-the-test-environment rule *is* quoted in substance (184–189,
455–457), which is good, but the **broader** set of *"two standing project
rules"* that Alternative B says it contradicts (line 390) is never
enumerated, so a reader cannot verify whether the placement violates them or
which two rules are meant. Likewise the "manual procedure" for the rebuild
path is asserted to exist in `MEMORY.md` but is neither quoted nor linked with
a path — and the document elsewhere argues the suite must *not* depend on
`MEMORY.md` content. A reader holding only this document cannot check any of
these claims.

### 9. Severity: Major
**Affected Scope:** Lines 36–41; line 38 (`me.stop()`); line 40
(`sdcodex-new`); line 808 (`sdcodex-swap`)

**Discrepancy Description & Rationale:** The incident that motivates the whole
document is narrated with specific project artifacts — `me.stop()`,
`sdcodex-new`, `sdcodex-swap`, *"stopping old self"* — none of which are
defined. `me.stop()` in particular is a method on an object called `me` that
the document never introduces; a reader cannot tell whether it is a method on
a `Rebuilder` class, a `self` reference, or a CLI verb. The *"six logged
rebuilds"* are asserted without saying where the logs live. These names are
load-bearing for understanding *why* the Docker path is excluded from testing,
so they need at least a one-line gloss.

### 10. Severity: Major
**Affected Scope:** Non-Functional "Security and privacy" (453–469); item 3
`conftest.py` (594–597)

**Discrepancy Description & Rationale:** The `no_network` autouse fixture is
specified as replacing *"`requests.Session.request` and `socket.socket` with a
raising stub"*. That does not guarantee *"no network access"* as claimed
(478–480) — `requests.get` bypasses `Session.request` — and it is arguably
too broad in the other direction: `socket.socket` is also used by the local
Flask test client and by SQLite/pytest machinery, so a blanket replacement
will likely break the very tests it protects. More importantly, the *frontend*
suite's network prohibition is unaddressed on the backend side — the document
says the frontend imports `lib/backend.ts`, which uses `fetch`; the backend
`no_network` fixture is irrelevant to it, and item 12 stubs `fetch` manually
only for that one module. The document states a global requirement (*"Every
network call must be stubbed"*) without a mechanism that covers the whole
suite.

### 11. Severity: Major
**Affected Scope:** Non-Functional "Security and privacy" (466–468)

**Discrepancy Description & Rationale:** *"The project record notes a GitHub
token is stored in the database and in `.env`, so any fixture that constructs
settings rows must use an obviously fake token"* names a credential class and a
storage location but not the settings key. Nothing says the suite must not
read the *real* `testing/` `.env` or database, and the `env` fixture is
described as setting `DATABASE_URL` and `SECRET_KEY` only. Since the suite
runs *inside* `testing/`, which has its own `.env` and its own `sdcodex.db`, a
reader is left without a clear statement of which real secrets the suite might
encounter and how they are neutralised.

### 12. Severity: Major
**Affected Scope:** "Where the suite lives" (172–179); "The suite lives in the
`testing/` sibling repository" (164–171)

**Discrepancy Description & Rationale:** The document asserts as fact that
`testing/` is a checkout of the same upstream repository with `origin` =
`https://github.com/LainStable/SDCodex.git`, that the core checkout's remote
is named `upstream`, and that the two sit at specific commits (`c79000b` and
`19ced1e`, *"twenty-five commits behind"*). None is verifiable from the
document, and the naming (`upstream` vs `origin` for the *same* URL) is
confusing enough that a reader will want to check before acting. The phrase
*"**the** sibling `testing/` repository"* also implies a specific directory
layout — `testing/` sitting next to the core checkout — that the document
assumes but never states as a prerequisite. The relationship between the *Git*
relationship (same origin) and the *filesystem* relationship (sibling
directory) needs stating cleanly; the `core_root` default of `../`
(line 208) confirms a filesystem-sibling assumption.

### 13. Severity: Nit
**Affected Scope:** "Where the suite lives" (172); item 9 (668); Verification
Plan (790)

**Discrepancy Description & Rationale:** The document mixes two senses of
"the `testing/` repository" and "the core repository". Sometimes it means the
deployed test *environment* directory, sometimes the *Git* remote. Line 172
says *"The suite lives in the `testing/` sibling repository, not in core"* and
then *"`testing/` is a checkout of the same upstream repository"* — the same
token denotes a directory, a working tree and a repository across the
document.

### 14. Severity: Nit
**Affected Scope:** "The frontend suite: pure functions only, no DOM" (306–327);
items 10–13

**Discrepancy Description & Rationale:** The document asserts these modules
are *"pure functions with inputs and outputs"* and *"need no renderer and no
DOM"*, but `lib/scan.ts` is described in the plan as reading a safetensors
*header* (a file read) and `lib/backend.ts` as performing a health *probe*
(network). Both are stubbed in the plan, but the architectural section's
framing misrepresents them and would mislead someone deciding test scope. The
document never states the boundary between "pure" and "stubbed I/O" that it
actually relies on.

### 15. Severity: Nit
**Affected Scope:** item 13 (708–716); "The frontend suite" (320–322)

**Discrepancy Description & Rationale:** *"Assert that a known Material name
resolves through the alias table, that an underscore form resolves to its
hyphenated equivalent"* — the alias table and the underscore-to-hyphen rule are
described nowhere, and it is not said whether the normalisation is a property
of the table, of the lookup function, or of a preprocessing step. A reader must
open `fanIcon.tsx` to learn what *"resolves"* means here.

### 16. Severity: Nit
**Affected Scope:** item 12 (698–706)

**Discrepancy Description & Rationale:** *"the negative probe result is cached
for the documented interval"* — the interval is not documented in this
document and no value is given.

### 17. Severity: Nit
**Affected Scope:** "What is not being built" (352–364); "The Compose split"
(329–339); item 7 (648–656)

**Discrepancy Description & Rationale:** The Compose-split test asserts that
the core file *"is byte-identical to its committed form"* and, in CUJ 3, that
*"the override contains the new volume block"* — i.e. the test knows what the
*new* plugin's volume block should be. How the test determines that is never
explained (does it read the plugin's manifest? a generated file?). Similarly,
*"the marker-delimited section of the override parses as valid YAML"* requires
knowing that the marker-delimited region is itself a YAML fragment — an
implementation detail of the generator the document never shows.

### 18. Severity: Nit
**Affected Scope:** "Additional Resources" (498–515)

**Discrepancy Description & Rationale:** The resource list gives bare
filenames (`MEMORY.md`, `AGENTS.md`, `DESIGN.md`) with no repository-relative
paths, and `MEMORY.md`/`AGENTS.md` exist in *both* the core and `testing/`
trees (line 167 lists `testing/AGENTS.md` separately, so only the AGENTS file
is distinguished). A reader is unsure which copy is meant. And `MEMORY.md` is
called *"the project's accumulated record"* and *"the project record"*
throughout, but the phrase is never tied back to `MEMORY.md` in a single
sentence, so it reads as an undefined source of truth.

### 19. Severity: Nit
**Affected Scope:** "The Problem" (28–34); "Open Questions" (142–161)

**Discrepancy Description & Rationale:** The correction note states the AI
Renamer plugin *"ships a `unittest`-based suite at
`plugins/sdcodex-airenamer/tests/test_plugin_backend.py`"*. The plugin's
directory name (`sdcodex-airenamer`) differs from the plugin id used in the
document's own routing convention (`/ai-renamer/...`). A reader is unsure
which identifier to use when scanning `plugins/` in item 8's static check.

### 20. Severity: Nit
**Affected Scope:** "Verification Plan" (785–801); item 1 (549–559)

**Discrepancy Description & Rationale:** *"Backend stage: `pytest` from
`testing/backend/`"* — but `conftest.py` is in `testing/backend/` and the test
files in `testing/backend/tests/`, and the `core_root` fixture resolves the
core checkout with a sibling-relative default of `../`. Whether `../` from
`testing/backend/` is `testing/` or the core checkout is ambiguous, and the
resolution base is never stated. Relatedly, *"`bash testing/run_tests.sh` from
anywhere"* conflicts with the script's own spec of *"Resolving the repository
root from the script's own location"* (552) — the two read as contradictory.

---

## Overall assessment

The document is well-organised, has a clear problem statement, and its central
design decision (test the core tree from a sibling working tree, no Docker, no
browser, no refactoring) is legible. But as a *comprehension* exercise it
fails on three load-bearing points:

1. The **nine port scenarios** and **four-tier port precedence** that are the
   suite's raison d'être are never stated.
2. The **mechanical details** that make "import from the core tree" work
   (TypeScript path resolution, `sys.path` base, requirements sourcing) are
   absent.
3. The **placement rules** are stated in at least three mutually inconsistent
   ways.

A naive reader could explain the intent but could not implement the plan or
verify its safety claims without substantial additional sources.

---

## Cross-stage note

Stage 5 (Zoom Out, given source context) and Stage 6 (Comprehension, no
context) independently reached the same conclusion about placement: Stage 5
rated it a **Blocker** because the suite lives in a different checkout than
the code it tests, and Stage 6 flagged it as **Major** from the opposite
direction — a reader cannot determine which files may be written where.

The two stages also **disagree in severity** on the mechanical gaps, and the
disagreement is informative: with the source available, Stage 5 could *prove*
the nine scenarios were merely unstated (Major); without it, Stage 6 could
only observe that the reader cannot reconstruct them (also Major). Both agree
they block implementation.

One finding is superseded: Stage 6's paraphrase correctly reports the
in-document correction that one plugin ships a pytest suite, confirming the
naive reader did read the correction note.
