# Automated Test Suite for SDCodex

*   **Author:** nakedlittlezombie
*   **Status:** Draft
*   **Date:** 2026-11-03

--------------------------------------------------------------------------------

## Overview

This design adds an automated test suite to SDCodex: a backend suite that
executes the Flask application in-process and asserts on its HTTP handlers and
on the pure logic behind the self-rebuild path, plus a frontend suite that
covers the fallback chains and path-parsing helpers where silent regressions
have previously originated.

The suite runs from a single command, needs no Docker daemon and no running
stack, and lives in the sibling `testing/` repository so that the core
repository and the deployed test environment are left exactly as they are.

## The Problem

SDCodex has no automated tests. `app/package.json` defines `dev`, `build`,
`lint` and `preview` but no `test` script. `backend/requirements.txt` carries
runtime dependencies only. No plugin ships a test runner. Nothing executes
automatically before a change reaches the deployment.

> **Correction (2026-11-03, during EGM drift review).** The statement above was
> wrong when written. `plugins/sdcodex-airenamer` ships a `unittest`-based
> suite at `plugins/sdcodex-airenamer/tests/test_plugin_backend.py`, collected
> and run by pytest — 11 tests, currently passing. The other four plugins, the
> backend and the frontend have no test runner. The design below is
> unaffected: the goal is a suite covering the core, and the AI Renamer suite
> is an existing precedent for the pytest approach this design adopts.

That gap has already cost the project once. The rebuild path was verified by
hand and shipped with a self-kill flaw: the rebuild ran in a thread inside the
app container, so `me.stop()` killed its own process. All six logged rebuilds
died at "stopping old self", the container swap never ran, and a stale
port-less `sdcodex-new` was left behind. Recovering from that state is where a
default-port container slips in.

The gap shapes how risky code gets validated. `_resolve_ports()` in
`backend/sdcodex/rebuilder.py` implements four-tier port precedence and is
described in the project record as "verified with a 9-scenario simulation" — a
simulation, not a suite. `_interp` resolves nested Compose defaults
innermost-first; a single-pass outer-first regex left a stray `}` and broke
every rebuild port mapping, and the fix was to loop to a fixed point. Neither
behaviour is pinned by an assertion.

The same pattern recurs elsewhere. `docker-compose.yml` and
`docker-compose.override.yml` split responsibilities by convention, with the
core file kept pristine and plugin-owned sections delimited by
`--- PLUGIN VOLUMES START ---` and `--- PLUGIN ENV START ---` markers. Nothing
checks that split survives a plugin install. Plugin pages are embedded as
iframes at `/api/plugins/<plugin-id>/page/<page-slug>`, and a relative link
inside plugin HTML resolves as an invalid page slug, which renders a
missing-page screen instead of raising an error.

These are all test-shaped problems that the absence of a harness forced into a
manual, incident-driven workflow.

The proposed solution is a test suite that executes those behaviours rather
than arguing about them.

## Goals

*   Provide one command that runs every test in the project and exits non-zero
    on failure.
*   Execute the rebuild and port-resolution logic as assertions, including the
    nine port scenarios that currently exist only as prose.
*   Pin the Compose split and the plugin page routing contract so a regression
    fails in CI instead of rendering a blank screen.
*   Leave the existing deployment untouched: the test environment, its
    container and its image must be byte-identical after a test run.
*   Make a red result meaningful, so it gets acted on rather than ignored.

## Non-Goals

*   Not a rewrite of `backend/sdcodex/` or `app/src/`. Production code is not
    being restructured for testability; tests are added around it.
*   Not a change to the plugin distribution model, the Plugin Hub catalogue, or
    the beta-channel branching scheme.
*   Not a change to the self-update or blue-green rebuild mechanism.
*   Not a browser-based end-to-end suite. A browser dependency and a large
    install are not worth it, because the highest-value targets here are pure
    functions and HTTP handlers.
*   Not a performance benchmarking suite.
*   Not a coverage-percentage gate on the first release of the suite.

## Critical User Journeys (CUJs)

### CUJ 1: Run the whole suite before pushing a core change

*   **Given**: A developer has modified `backend/sdcodex/` or `app/src/` on a
    branch, with Python 3.11+ and Node 20+ available locally.
*   **When**: They run the single test command from the repository root.
*   **Then**: Backend and frontend tests both execute and report a combined
    pass or fail. A failure names the failing test and its assertion. The exit
    code is non-zero.

### CUJ 2: Change port precedence and get told if it is wrong

*   **Given**: A developer edits `_resolve_ports()` in
    `backend/sdcodex/rebuilder.py`.
*   **When**: They run the backend suite.
*   **Then**: The nine scenarios previously only argued about execute as
    assertions, and the report identifies which behaviours changed.

### CUJ 3: Add a plugin without breaking the Compose split

*   **Given**: A developer adds a plugin with volumes, causing
    `docker-compose.override.yml` to be regenerated with a new
    `--- PLUGIN VOLUMES START ---` block.
*   **When**: They run the backend suite.
*   **Then**: The suite asserts that `docker-compose.yml` is unchanged from its
    committed form, that the override contains the new volume block, and that
    the marker delimiters still separate plugin-owned content.

### CUJ 4: Catch a broken plugin page link before it ships

*   **Given**: A developer edits a page under `plugins/<id>/pages/` and
    introduces a relative link such as `tasks.html`.
*   **When**: They run the suite.
*   **Then**: A test asserts every internal page link resolves to a routed page
    slug, and the failure message shows the offending file and the expected
    full URL form.

### CUJ 5: Verify the deployment is untouched by the test run

*   **Given**: The core test environment runs the suite.
*   **When**: The suite completes.
*   **Then**: The test deployment's container, image tag and filesystem are
    identical to their pre-run state. The suite never touches the test
    deployment directory, never runs `docker compose up` or `docker compose
    build` in the core tree, and never retags the production image.

--------------------------------------------------------------------------------

## Open Questions

*   **Language**: Is the sibling `testing/` repository written in Python, or
    should it be Node? A polyglot suite needs two runners and two CI steps.
*   **Docker stubbing depth**: `_resolve_ports()` reads live Docker state. How
    much of that is stubbed — the Docker SDK client only, or container
    inspection as well?
*   **Frontend runner**: Vitest matches the Vite toolchain, but the repository
    has no test dependency of any kind today. Is adding one acceptable, or
    should frontend coverage stay limited to checks that run under Node's own
    test runner? This choice has a consequence the brief did not raise: the
    Dockerfile runs `npm ci` without `--omit=dev`, so a runner added as a
    `devDependency` would be installed into the production image. Node's
    built-in runner avoids the question; Vitest does not. See the Placement
    Rules section below.
*   **CI trigger**: Should the suite run on every push to `upstream/main`, or
    only on release? The current release workflow gates on `tsc --noEmit` and
    `npm run build` alone.
*   **Plugin coverage**: Do the plugin repositories get their own suites in
    their own repositories, or does the sibling suite reach into them? They
    are separate Git repositories with separate release cycles.

## Technical Plan (Architecture)

### Where the suite lives

The suite lives in the `testing/` sibling repository, not in core. `testing/`
already carries its own `AGENTS.md`, `MEMORY.md`, `DESIGN.md`, `app/` and
`backend/`, is ignored by the core repository through the `testing/` entry in
`.gitignore`, and carries the same absence of a `test` script in its
`app/package.json`.

**`testing/` is a checkout of the same upstream repository, not a copy.** Its
`origin` remote is `https://github.com/LainStable/SDCodex.git` — the same URL
the core checkout calls `upstream`. The two directories are therefore two
working trees of one project, at different commits: the core checkout was at
`c79000b` and `testing/` at `19ced1e`, twenty-five commits behind
`origin/main` at the time of writing. This is the sense in which `testing/` is
"the test environment": it is a deployed instance of the same code, with its
own container, its own Compose stack and its own `.env`.

That shared origin is what makes the placement decision non-obvious, and it
cuts both ways.

**The rule it protects.** The project rule is that the test environment —
including its container and its image — must remain untouched. A suite that
lives in core, or one that runs against the deployed `testing/` directory,
would either share a tree with the deployment or require editing it. The
suite therefore writes only inside `testing/`, and never inside the deployed
application tree that the container serves.

**The hazard it creates.** Because both trees come from the same repository,
a change committed to `testing/` is a change to the project's own history, and
a `git pull` in `testing/` moves the deployed instance forward. Two rules
follow, and they are part of the design rather than incidental to it:

*   The suite's own files — `run_tests.sh`, `backend/tests/`,
    `backend/conftest.py`, the frontend `*.test.ts` files — are additions to
    the `testing/` tree and nothing else. They must never touch
    `testing/app/src/`, `testing/backend/sdcodex/` or `testing/docker-compose.yml`,
    because those are the deployed application, not test scaffolding.
*   The suite reads the **core** tree as its subject under test, not
    `testing/`. `testing/` is 25 commits behind and its source files differ
    from core's in twenty places, so a suite that asserted against
    `testing/app/src/lib/categories.ts` would be testing stale code. The
    fixtures resolve the core checkout by path and import from there.

This means the suite is not self-contained inside `testing/`: it needs a path
to the core checkout. The `core_root` fixture supplies it, from an
environment variable with a sibling-relative default. When `testing/` is
deployed as a container without the core tree present, the suite does not
run — which is correct, because a deployed instance is a thing to observe, not
a thing to test.

### Two suites, two runners, one entry point

The backend and frontend need different runners and different runtimes, so the
suite is split by language while sharing one command:

```text
testing/
├── run_tests.sh              <- single entry point, the only thing a human runs
├── backend/
│   ├── requirements-test.txt <- pytest and friends, pinned
│   ├── conftest.py          <- shared fixtures: app factory, temp DB, stubs
│   └── tests/
│       ├── test_rebuilder_ports.py
│       ├── test_rebuilder_interp.py
│       ├── test_api_health.py
│       ├── test_compose_split.py
│       └── test_plugin_page_links.py
├── app/
│   ├── package.json          <- gains a "test" script
│   └── src/**/*.test.ts      <- colocated frontend tests
└── plugins/                  <- page-link checks only, no suites yet
```

`run_tests.sh` runs the backend suite, then the frontend suite, then the
plugin checks, and exits non-zero if any stage fails. It prints a combined
summary. A developer runs one command and reads one result.

```text
  run_tests.sh
       |
  +----+----+----+
  |    |    |
pytest vitest link check
  |    |    |
  +----+----+----+
       |
  combined exit code
```

The stages are sequential rather than parallel on purpose. The total runtime is
a few seconds, and a single combined summary is worth more than a few seconds
of wall-clock saving. CI can parallelise the stages later without changing
the entry point.

### The backend suite: real app, injected seams

The Flask application already exposes an app factory,
`create_app(db_path: str | None = None)`, in `backend/sdcodex/__init__.py`. It
accepts a database path, which is the seam the suite needs: each test session
creates a temporary SQLite file and gets an isolated application instance with
no shared state and no risk of touching `backend/data/sdcodex.db`.

HTTP handlers are exercised through Flask's `test_client()`. The request path
is the real one — the same blueprints, the same decorators, the same
`after_request` security-header hook — so a test that asserts a
`Cache-Control: no-store` header on `/api/settings` is asserting against the
behaviour a deployed client sees.

The rebuild logic needs two different levels of testing, and the distinction
matters:

**Pure functions are called directly.** `rebuilder._interp(value, env)` takes a
string and an environment dictionary and returns a string. It has no I/O, so
the suite calls it directly and asserts on the return value. This is where the
innermost-first nested-default resolution is pinned, including the case that
previously broke: a nested default such as
`${SDCODEX_PORT:-${PORT:-5000}}` must resolve to the innermost default, and
must never leave a stray `}` in the output.

**Port resolution is called with constructed inputs.**
`_resolve_ports(port_specs, live_port, startup_env, file_env, env_mtime,
started_at)` already accepts every input it needs as parameters — the port
specs, the live binding, the startup environment, the file environment, and
the two timestamps that establish "was this edited after the container
started". This is the decisive fact for the design: **the nine scenarios can
be executed without a Docker daemon and without refactoring production code.**
The suite constructs the inputs for each scenario and asserts on the returned
mapping.

The Docker-dependent half of the rebuild — `_rebuild_container()`, the blue-green
swap, the sibling lifecycle — is not unit tested. It requires a daemon and it
mutates live containers. It is covered by the manual procedure that already
exists in `MEMORY.md`, and CUJ 5 asserts that the automated suite never enters
that territory.

**The Docker SDK client is stubbed at one seam.** `rebuilder._docker_client()`
is the single function that constructs the Docker SDK client. The suite
replaces it with a fake object exposing only the calls the code under test
makes. This is the whole of the "Docker stubbing depth" answer: the client is
stubbed, the container-inspection logic is exercised against fake container
objects, and nothing touches a real daemon.

### The frontend suite: pure functions only, no DOM

The frontend targets are chosen for the same reason the backend targets are
chosen — they are where silent regressions have originated:

*   `lib/categories.ts` maps Civitai API model types to folder categories
    (`TextualInversion` to `Embedding`, and so on). A wrong mapping puts a
    model in the wrong Library section, silently.
*   The `baseModelFromPath` fallback chain in `lib/scan.ts` resolves a base
    model from a sidecar, then a safetensors header, then folder and filename
    tokens, in that order. Each fallback has its own failure mode.
*   `lib/backend.ts` implements backend-first with a localStorage fallback.
    The fallback path is the one that runs when the backend is unreachable,
    which is exactly the path that is least exercised.
*   `components/fanIcon.tsx` maps Material and Font Awesome names to glyphs and
    falls back to a plugin initial for anything unrecognised.

These are functions with inputs and outputs. They need no renderer and no DOM,
so the frontend suite runs under Node's own test runner if Vitest is judged
unacceptable, or under Vitest if it is preferred. The brief left this open;
the architecture does not depend on the answer, and only the `package.json`
script line differs between the two.

### The Compose split and plugin page links: static assertions, no app needed

Two of the five user journeys need no running application at all.

**The Compose split** is a static assertion over two files. The test reads
`docker-compose.yml` and `docker-compose.override.yml` and asserts three
things: the core file contains no `--- PLUGIN VOLUMES START ---` marker, the
override file does contain that marker, and the marker-delimited section of the
override parses as valid YAML. Asserting on the markers rather than on the
full file contents is what keeps the test from failing every time a plugin
legitimately changes its volume list.

**Plugin page links** are a static scan of the plugin `pages/` directories. For
every `.html` file under `plugins/<id>/pages/`, every internal `href` that
points at another page is checked against the rule that internal page links
must use the full routed form `/api/plugins/<plugin-id>/page/<page-slug>`.
A relative link such as `tasks.html` is a finding, and the failure message
names the file and the offending link.

This check is what catches the defect recorded in the project record, where a
relative link resolved as an invalid page slug and rendered a missing-page
screen instead of erroring. It is also cheap: a directory walk and a regex.

### What is not being built

*   No Docker-based integration environment. The daemon requirement collides
    with the untouched-deployment rule.
*   No browser-based end-to-end suite.
*   No refactoring of production code to add injection points. The seams that
    the suite needs — `create_app(db_path)`, `_resolve_ports(...)`,
    `_interp(value, env)` — already exist.
*   No coverage percentage gate on the first release.
*   No test suites inside the plugin repositories yet. The plugin page link
    check reaches into them from `testing/`, which is a compromise: the plugin
    repositories have their own release cycles and may eventually own their
    own suites.

## Alternatives Considered

### Alternative A: Docker-based integration tests

*   **Pros**: Exercises the real container, the real Compose resolution and the
    real port bindings — the exact layer where the recorded rebuild flaw lived.
    A container-swap regression cannot hide from it.
*   **Cons**: Requires a Docker daemon in CI. The natural implementation is to
    run Compose against the test deployment directory and image, which the
    project rules forbid. Every test would also pay container startup, so the
    suite would be minutes rather than seconds, and a failure would be
    ambiguous between "the code is wrong" and "the daemon is unhappy".
*   **Reason for Rejection**: Rejected by author: the daemon requirement and
    the collision with the untouchable test deployment outweigh the fidelity
    gain. The behaviours that actually broke — nested Compose interpolation and
    port precedence — are pure functions or pure-parameter functions, and are
    reachable without a daemon.

### Alternative B: Put the suite in the core repository instead of `testing/`

*   **Pros**: Tests travel with the code they test. A contributor who clones
    the core repository gets the suite automatically and cannot forget to run
    it. CI on the core repository would run tests on every push with no
    cross-repository wiring.
*   **Cons**: Directly contradicts two standing project rules. The core
    repository does not vendor the test deployment, and the test deployment
    directory must never be edited. Committing a suite into core creates
    pressure to eventually merge the two, which is the arrangement the rules
    exist to prevent. It also puts test dependencies — `pytest`, a frontend
    runner — into the core runtime environment, where
    `backend/requirements.txt` is deliberately runtime-only.
*   **Reason for Rejection**: Rejected by author: the sibling-repository
    convention and the never-edit-the-test-deployment rule both point away from
    core, and keeping test dependencies out of the runtime manifest is worth
    the cross-repository wiring.

### Alternative C: Refactor production code for testability first

*   **Pros**: Would allow the Docker-dependent rebuild path to be tested
    directly rather than through a stubbed client. Dependency injection
    throughout is the textbook position, and it removes the need for the
    `_docker_client()` monkeypatch.
*   **Cons**: Touches code that has already failed once in production, during
    the period when the project record shows the system is being stabilised.
    `rebuilder.py` is 686 lines of interleaved I/O and decision logic; a
    refactor pass over it is a large diff with its own regression surface,
    delivered before any test exists to catch that regression.
*   **Reason for Rejection**: Rejected by author: the seams the suite needs
    already exist — `create_app(db_path)`, `_resolve_ports(...)`,
    `_interp(value, env)`. Refactoring production code before the suite exists
    trades a testable system for an untestable refactor.

### Alternative D: Frontend end-to-end tests with a headless browser

*   **Pros**: Would cover the sidebar hover-expand and pin behaviour, the
    radial fan layout, the grid responsiveness across breakpoints, and the
    blocking auth gate as a user experiences them. These are exactly the
    behaviours that are hard to assert without a renderer.
*   **Cons**: Adds a browser download and a browser process per run. Playwright
    in particular pulls a large browser payload into an environment that
    currently installs only `npm ci` for the frontend build. The flaky-surface
    cost is high: the grid breakpoints, the hover transitions and the pin
    behaviour are all timing-sensitive.
*   **Reason for Rejection**: Rejected by author: the highest-value frontend
    targets — the type mapping, the base-model fallback chain, the
    backend-first fallback, the glyph fallback — are pure functions that a
    headless browser would exercise more expensively and less precisely. A
    browser suite is a reasonable later addition, not a first one.

### Alternative E: A single Python suite that tests the frontend by proxy

*   **Pros**: One runner, one CI job, one language for the whole project. No
    Node toolchain in the test path, and no `package.json` change in
    `testing/app/`.
*   **Cons**: The frontend code is TypeScript. A Python suite would either
    re-implement the functions it claims to test — in which case it tests
    nothing — or shell out to a Node process to execute them, which is the
    two-runner design with extra steps and less clarity. The type mapping in
    `lib/categories.ts` is the clearest case: re-implementing it in Python
    proves the Python copy is consistent, not that the shipped TypeScript is.
*   **Reason for Rejection**: Rejected by author: the frontend targets must
    execute the shipped TypeScript, so Node has to be in the loop. The only
    real question is which Node test runner, and the architecture is the same
    either way.

## Non-Functional Requirements

### Security and privacy

The suite reads the core tree and writes only inside `testing/`. It must never
write to the core checkout, the test deployment directory, or the Docker
daemon.

Two specific exposures need care. The backend suite imports production modules
that read environment variables, including `DATABASE_URL` and `SECRET_KEY`;
the suite must pin these to temporary values so a developer's shell environment
cannot redirect a test at a real database. The frontend suite imports modules
that read `localStorage` and `indexedDB`; those need fakes rather than a
browser.

No test fixture may contain a real credential. The project record notes a
GitHub token is stored in the database and in `.env`, so any fixture that
constructs settings rows must use an obviously fake token.

### Runtime and cost

The suite must complete in seconds. That is a design constraint, not an
optimisation target: a suite developers wait on is a suite developers skip.
This is the reason for excluding the browser suite and the Docker environment,
and the reason the stages run sequentially rather than attempting more
parallelism than the runtime allows.

The suite must not require network access. The backend has a Civitai client
and a GitHub token path; tests that reached either would be slow and
unreliable. Every network call must be stubbed.

### Rollout

The suite ships in the `testing/` repository and is additive. It changes no
production file and no deployment artefact.

The `testing/app/package.json` change — adding a `test` script — is the only
modification to a file that mirrors a core file. It must be mirrored back to
core's `app/package.json` only if the project decides core should also expose
the script; the suite itself does not require it to.

The first release carries no coverage gate. A percentage floor applied to a
suite that starts at a low number is a number that gets ignored or waived,
which teaches the team that the gate does not mean anything. The measurement
is collected and reported so the team can see where the gaps are, and the
threshold is set later against a real baseline.

## Additional Resources

*   `MEMORY.md` — the project's accumulated record: the rebuild self-kill
    incident, the port precedence tiers, the Compose split convention, the
    plugin page routing rule, the release workflow, and the constraint that the
    test deployment must never be modified.
*   `AGENTS.md` — the standing project instructions, including the
    never-modify-the-test-environment rule and the post-task commit
    convention.
*   `DESIGN.md` — the design token source. Not directly relevant to a test
    suite, but it establishes that the project treats visual consistency as a
    hard constraint, which is the standard the suite's UI-adjacent assertions
    would have to meet if the browser suite is added later.
*   `backend/sdcodex/rebuilder.py` — the module under test for ports and
    interpolation.
*   `backend/sdcodex/__init__.py` — the app factory seam.
*   `testing/AGENTS.md` — the sibling repository's own instructions, which the
    suite must follow.

## Future Improvements

*   **Browser-level UI coverage.** Once the pure-function frontend suite is in
    place, a small headless suite for the sidebar hover-expand and pin
    behaviour, and for the grid breakpoints at each Tailwind viewport, would
    close the remaining frontend gap.
*   **Plugin-owned suites.** The plugin repositories have their own release
    cycles and would be better served by suites they own. The page-link check
    in `testing/` is a stopgap.
*   **Coverage baseline and threshold.** Collect coverage from the first
    release, then set a floor against the real number rather than an
    aspirational one.
*   **A rebuild smoke test against a disposable daemon.** Not the real
    deployment, but a throwaway Compose project in a temporary directory,
    which would satisfy the fidelity goal of Alternative A without touching
    anything the rules protect.
*   **Property-based testing of the port precedence.** `_resolve_ports()` has
    four tiers and five inputs. A property-based test could generate input
    combinations and assert the invariants — that the returned mapping always
    has a `5000/tcp` entry, that a live port is never silently replaced by a
    default — rather than pinning nine named scenarios.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

Every file below lives in the `testing/` sibling repository. No file in the
core checkout is created, modified or deleted by this plan, with one exception
noted in item 12.

### Target Files to Create/Modify

#### 1. `testing/run_tests.sh` (Create)

*   **Type / Scope**: Shell entry point, the only command a developer runs.
*   **Proposed Changes**: Resolve the repository root from the script's own
    location. Run the backend suite, then the frontend suite, then the plugin
    page-link check, capturing each stage's exit status. Print a combined
    summary naming the failing stage and its output. Exit with the first
    non-zero status. Accept `--backend-only`, `--frontend-only` and
    `--plugin-only` flags so a developer can run one stage while iterating.
    Do not `set -e` around the stage calls — the script must run every stage
    and report all failures, not stop at the first.

#### 2. `testing/backend/requirements-test.txt` (Create)

*   **Type / Scope**: Python test dependencies, pinned.
*   **Proposed Changes**: `pytest` and `pytest-cov`, pinned to exact versions.
    The production dependencies are read from the core
    `backend/requirements.txt` at run time rather than duplicated here, so the
    suite cannot drift from the runtime it tests.

#### 3. `testing/backend/conftest.py` (Create)

*   **Type / Scope**: Shared pytest fixtures.
*   **Proposed Changes**:
    *   A `core_root` fixture resolving the path to the core checkout, taken
        from the `SDCODEX_CORE_ROOT` environment variable with a
        sibling-relative default of `../`. This is the fixture that makes the
        suite test the core tree rather than the stale `testing/` tree — the
        two are separate working trees of the same repository and only one of
        them is current. The fixture must fail with a clear message when the
        resolved path does not contain `backend/sdcodex/__init__.py`, rather
        than silently falling back to `testing/`.
    *   A `sys.path` fixture that inserts the **core** `backend/` directory so
        `import sdcodex` resolves to the real production package, not to the
        copy inside `testing/backend/`.
    *   A `frontend_root` fixture resolving the core `app/` directory, for the
        frontend stage to import from.
    *   An `app` fixture calling `create_app(db_path=<tempfile>)`, yielding the
        Flask app and its `test_client()`, and tearing down the database
        connection afterwards. The temp path must be inside a pytest
        `tmp_path`, never inside the core tree.
    *   An `env` fixture that sets `DATABASE_URL` to the temp database and
        `SECRET_KEY` to a fixed test value, restoring the previous environment
        afterwards. This is what stops a developer's shell environment from
        redirecting a test at a real database.
    *   A `no_network` autouse fixture that replaces `requests.Session.request`
        and `socket.socket` with a raising stub, so any test that accidentally
        reaches the network fails loudly instead of silently depending on
        Civitai or GitHub being reachable.

#### 4. `testing/backend/tests/test_rebuilder_interp.py` (Create)

*   **Type / Scope**: Unit tests for Compose variable interpolation.
*   **Proposed Changes**: Parametrised cases against `rebuilder._interp`:
    *   A plain value with no `${}` reference passes through unchanged.
    *   A single reference resolves from the supplied environment.
    *   A nested default `${A:-${B:-5000}}` resolves innermost-first, and the
        result contains no stray `}` — the regression that broke every rebuild
        port mapping.
    *   A nested default where the outer variable is set yields the outer value.
    *   A reference to an undefined variable with no default resolves to the
        empty string.
    *   A reference cycle terminates rather than looping, bounded by the
        implementation's maximum pass count.
    *   A variable name containing `$`, `{` or `}` is not substituted.

#### 5. `testing/backend/tests/test_rebuilder_ports.py` (Create)

*   **Type / Scope**: Unit tests for host-port precedence.
*   **Proposed Changes**: Parametrised cases against
    `rebuilder._resolve_ports(port_specs, live_port, startup_env, file_env,
    env_mtime, started_at)`, covering the nine documented scenarios:
    post-start `.env` edit, stale-`.env` shell run, consistent custom port,
    the default, a manual `docker run -p`, a missing `.env`, a garbage `.env`,
    a missing self-lookup, and a port-preserving plugin rewrite. Each case
    asserts the returned mapping's `5000/tcp` entry. Two further assertions
    are structural: the returned mapping always contains a `5000/tcp` key, and
    a live port is never replaced by `5000` when a live binding was supplied.
    `_docker_client` is monkeypatched to a fake so no daemon is contacted.

#### 6. `testing/backend/tests/test_api_health.py` (Create)

*   **Type / Scope**: HTTP handler tests through the Flask test client.
*   **Proposed Changes**:
    *   `GET /api/health` returns 200 with the expected JSON shape.
    *   Every response carries `X-Content-Type-Options: nosniff`,
        `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: same-origin` and the
        `Permissions-Policy` header, matching the `after_request` hook.
    *   A path under `/api/settings` returns `Cache-Control: no-store`, and a
        path outside that set does not.
    *   A protected route returns 401 with `{"error": "unauthorized"}` when no
        session cookie is present.
    *   `POST /api/auth/bootstrap` creates the first user, and a second call
        returns 403 with `users already exist`.
    *   `POST /api/auth/login` sets the session cookie; a subsequent protected
        request with that cookie succeeds.
    *   An admin-only route returns 403 for a non-admin and 401 for an
        anonymous caller — the two cases are distinct and must not be conflated.

#### 7. `testing/backend/tests/test_compose_split.py` (Create)

*   **Type / Scope**: Static assertions over the Compose files.
*   **Proposed Changes**: Read the core `docker-compose.yml` and
    `docker-compose.override.yml`. Assert that the core file contains no
    `--- PLUGIN VOLUMES START ---` marker, that the override file does, that
    the marker-delimited region of the override parses as valid YAML, and that
    the core file is byte-identical to its committed form. The last assertion
    is what catches a runtime write into a tracked file.

#### 8. `testing/backend/tests/test_plugin_page_links.py` (Create)

*   **Type / Scope**: Static scan of plugin page HTML.
*   **Proposed Changes**: Walk `plugins/<id>/pages/` in the core tree. For
    every `.html` file, extract internal `href` values. A link that points at
    another page must use the full routed form
    `/api/plugins/<plugin-id>/page/<page-slug>`; a relative `.html` link is a
    failure naming the file and the offending link. Links to external hosts
    and to anchors are ignored.

#### 9. `testing/app/package.json` (Modify)

*   **Type / Scope**: Frontend test manifest.
*   **Proposed Changes**: Add a `"test"` script. The script body is the only
    line that differs between the Vitest and Node-native choices, so this file
    is the single place where the open question about the frontend runner is
    decided. Add the chosen runner to `devDependencies`, pinned. No existing
    dependency, script or version changes.

#### 10. `testing/app/src/lib/categories.test.ts` (Create)

*   **Type / Scope**: Frontend unit test, API-to-folder type mapping.
*   **Proposed Changes**: Assert that each Civitai API type maps to the
    expected folder category, including `TextualInversion` to `Embedding`.
    Assert that a folder category passes through unchanged, and that an
    unknown type falls back to `Other`. Assert that the accent colour lookup
    falls back from the type to the folder category. The import path must
    resolve to the **core** `app/src/lib/categories.ts`, not to the copy in
    `testing/app/src/lib/`.

#### 11. `testing/app/src/lib/scan.test.ts` (Create)

*   **Type / Scope**: Frontend unit test, base-model resolution chain.
*   **Proposed Changes**: Assert the precedence order of
    `baseModelFromPath`: the sidecar value wins, then the safetensors header,
    then folder and filename tokens. Assert that an unreadable or
    non-`.safetensors` file yields an empty base model rather than raising.
    `localStorage` and `indexedDB` are replaced with fakes for the duration of
    the test. The import path must resolve to the core `app/src/lib/scan.ts`.

#### 12. `testing/app/src/lib/backend.test.ts` (Create)

*   **Type / Scope**: Frontend unit test, backend-first fallback.
*   **Proposed Changes**: Assert that a successful health probe is followed by
    a real request, that a failed probe throws the `backend unreachable`
    error rather than silently falling through, and that the negative probe
    result is cached for the documented interval. `fetch` is replaced with a
    stub; no real request is made. The import path must resolve to the core
    `app/src/lib/backend.ts`.

#### 13. `testing/app/src/components/fanIcon.test.ts` (Create)

*   **Type / Scope**: Frontend unit test, glyph resolution fallback.
*   **Proposed Changes**: Assert that a known Material name resolves through
    the alias table, that an underscore form resolves to its hyphenated
    equivalent, that a single-code-point value renders as that glyph, and that
    an unrecognised name falls back to the first character of the plugin
    name. The import path must resolve to the core
    `app/src/components/fanIcon.tsx`.

#### 14. `testing/AGENTS.md` (Modify)

*   **Type / Scope**: Sibling repository instructions.
*   **Proposed Changes**: Add a section describing the test suite: how to run
    it, how the core checkout is resolved (`SDCODEX_CORE_ROOT`, defaulting to
    the sibling directory), the rule that the suite reads the core tree as its
    subject under test, the rule that it writes only inside `testing/` and
    never into the deployed application tree, and the requirement that every
    new test cites the production symbol it covers.

### Placement Rules for the Suite's Own Files

The plan above places the frontend test files under `testing/app/src/lib/` and
`testing/app/src/components/`, which is where a colocated test convention
would put them. That location is inside the deployed application tree, and the
rule stated above forbids writing there.

The resolution is that the frontend test files are **the only** additions to
`testing/app/`, and they are inert with respect to the running deployment in
two independent ways.

First, the built frontend is served from `app/dist`, copied out of the build
stage at `COPY --from=frontend /build/app/dist /srv/frontend`. A `.test.ts`
file under `app/src/` is not imported by `main.tsx`, so it is never bundled
into `dist/` and never served.

Second, and more importantly, the deployed container does not run from
`testing/app/` at all in a way that would include them: the image build
copies `app/` wholesale and runs `npm run build`, which compiles only what
`main.tsx` reaches. The Compose stack then mounts the whole repository at
`/app` so in-UI `git pull` updates work — which means the deployed instance
*does* see `app/src/`, but only as source on disk. A `.test.ts` file sitting
in that tree is inert: it is not imported by the application and it is not
served, because the served artifact is `dist/`.

The backend test files sit under `testing/backend/tests/`, outside the
`backend/sdcodex/` package that the application imports, so they are not
importable by the running server.

The one file that requires care is `testing/app/package.json`, because it is
read by the image build at `COPY app/package.json app/package-lock.json
./app/` followed by `npm ci`. Adding a `test` script is inert, since the build
runs `npm run build`, not `npm test`. But adding a `devDependency` for the
runner changes what `npm ci` installs, and the `npm ci` in the Dockerfile does
not pass `--omit=dev`, so the runner's dependency tree would be installed
into the production image.

Two options resolve this, and the choice depends on the frontend runner
question that is still open:

*   If the runner is Vitest, it must be a `devDependency`, and the runner
    will be installed in the production image. That is a real increase in
    image size and attack surface, and it would need to be weighed against
    the benefit. An alternative is to keep the runner out of
    `package.json` entirely and invoke it through `npx` from the suite, which
    resolves it at test time without touching the manifest.
*   If the runner is Node's built-in test runner, there is nothing to add.
    `node --test` needs no dependency at all, which removes the problem
    outright.

This is a consequence worth surfacing rather than deciding silently: the
answer to the "which frontend runner" open question has a second-order effect
on the production image, and the brief did not raise it. The suite's
`package.json` change should be decided together with the runner choice, and
the image build should be checked afterwards to confirm the built output and
the installed dependency set are unchanged.

### Verification Plan

*   **Compilation/Build**: The suite must not require a build. The frontend
    tests import TypeScript modules directly through the runner's transform,
    so `npm run build` is not a prerequisite for running them.
*   **Unit Tests**: `bash testing/run_tests.sh` from anywhere. Backend stage:
    `pytest` from `testing/backend/`. Frontend stage: the `test` script from
    `testing/app/`. Plugin stage: `pytest` from `testing/backend/`.
*   **Static Analysis & Linting**: `npm run lint` in `testing/app/` must stay
    clean after the test files are added. The backend stage has no linter
    configured today; `python3 -m py_compile` over the test files is the
    equivalent floor.
*   **Test Coverage Requirement**: Coverage is collected and reported on the
    first release, but no threshold blocks the merge. The threshold is set
    later against the measured baseline.
*   **E2E/Integration**: None. The suite is unit and static-assertion level by
    design.

### Manual Checks the Suite Cannot Replace

Three behaviours remain outside the automated suite and are verified by hand
against the test deployment, which the suite must never touch:

*   The blue-green container swap and the `sdcodex-swap` helper container. This
    needs a live daemon and mutates containers.
*   The `docker compose` dev-stack path, which must continue to use
    `sdcodex-dev` and the `sdcodex:dev` tag.
*   The browser rendering of the sidebar hover-expand, the radial fan and the
    responsive grids.

*Drafted with EGM*
