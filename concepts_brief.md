# SDCodex — Concepts Brief

*   **Author:** nakedlittlezombie
*   **Date:** 2026-11-03
*   **Status:** Draft

> Generated from existing project knowledge (`AGENTS.md`, `MEMORY.md`, `DESIGN.md`,
> `CLAUDE.md`) rather than from a live brainstorm session. This brief is the
> predecessor context that `egm-draft` consumes. Questions it could not answer
> from the repository are listed under Open Questions.

---

## Overview

SDCodex is a dark-first workstation for managing Stable Diffusion models,
checkpoints and LoRAs. A Flask backend (`backend/sdcodex/`) exposes a JSON API
at `/api`; a React 19 + Vite frontend (`app/src/`) renders the operator
interface; a plugin system (`plugins/`) adds optional capabilities that are
distributed from a separate Plugin Hub repository and installed into the
container at runtime.

The design problem this brief addresses is not "add a feature" but **"make the
existing system testable without touching the deployment that proves it
works."**

## The Problem

SDCodex currently has no automated test suite anywhere:

*   `app/package.json` defines `dev`, `build`, `lint` and `preview`. There is no
    `test` script.
*   `backend/requirements.txt` lists runtime dependencies only — no `pytest`,
    no `conftest.py`, no `pytest.ini`.
*   Only one package in the repository has any tests at all: the AI Renamer
    plugin ships a pytest suite for its backend. Everything else — the
    frontend, the backend core, and the other four plugins — has none.

That absence has a cost that is already visible in the project record. The
rebuild path was verified by hand and shipped with a self-kill flaw: the
rebuild ran in a thread inside the app container, so `me.stop()` killed its own
process. All six logged rebuilds died at "stopping old self", the container swap
never ran, and a stale port-less `sdcodex-new` was left behind. Recovering from
that state is exactly where a default-port container slips in. The port
resolution logic was then repaired by reasoning about nine hypothetical
scenarios rather than by executing them, because there was no way to execute
them.

The same gap blocks every other high-risk path in the system:

*   `rebuilder.py` `_resolve_ports()` has four-tier port precedence (compose
    value under evidence, live binding, compose value, `5000` fallback) that is
    documented as "verified with a 9-scenario simulation" — a simulation, not a
    test suite.
*   `_interp` resolves nested compose defaults innermost-first. A single-pass
    outer-first regex left a stray `}` and broke every rebuild port mapping. The
    fix was to loop to a fixed point. There is no regression test pinning that
    behaviour.
*   `docker-compose.yml` and `docker-compose.override.yml` split responsibilities
    by convention ("core file stays pristine", "PLUGIN VOLUMES START" markers).
    Nothing verifies that split survives a plugin install.
*   Plugin page routing (`/api/plugins/<id>/page/<slug>`) broke silently when
    plugin HTML used relative `.html` links instead of full routed URLs — the
    page rendered as a missing-page screen rather than erroring.

Every one of these is a test-shaped problem that the absence of a test harness
forced into a manual, incident-driven workflow.

## Goals

*   Give the backend and frontend an automated test path that runs from a
    single command, with no Docker daemon and no running stack required.
*   Make the rebuild and port-resolution logic — the code that has already
    failed once in production — executable as tests rather than as prose
    arguments.
*   Pin the Docker Compose split (core file vs. generated override) and the
    plugin page routing contract so a regression fails loudly in CI instead of
    rendering a blank screen.
*   Keep the existing deployment untouched. The test environment, its Docker
    container and its image must remain byte-identical to how they are today.
*   Produce coverage that a maintainer can trust without reading the test
    source, so that a red result is acted on rather than ignored.

## Non-Goals

*   Not a rewrite of `backend/sdcodex/` or `app/src/`. The production code is
    not being restructured to be testable; tests are added around it.
*   Not a change to the plugin distribution model, the Plugin Hub catalogue, or
    the beta-channel branching scheme.
*   Not a change to the self-update or blue-green rebuild mechanism itself.
*   Not a new end-to-end browser test framework. Playwright or an equivalent
    adds a browser dependency and a large install; the highest-value targets
    here are pure functions and HTTP handlers.
*   Not a performance benchmarking suite.

## Critical User Journeys

### CUJ 1: Run the whole suite before pushing a core change

*   **Given**: A developer has modified `backend/sdcodex/` or `app/src/` on a
    branch, with Python 3.11+ and Node 20+ available locally.
*   **When**: They run the single test command from the repository root.
*   **Then**: Backend tests and frontend tests both execute and report a
    combined pass/fail. A failure names the failing test and its assertion.
    Exit code is non-zero.

### CUJ 2: Change port precedence and get told if it is wrong

*   **Given**: A developer edits `_resolve_ports()` in
    `backend/sdcodex/rebuilder.py`.
*   **When**: They run the backend suite.
*   **Then**: The nine scenarios that were previously only argued about
    (post-start `.env` edit, stale-`.env` shell run, consistent custom port,
    default, manual `docker run`, missing or garbage `.env`, missing
    self-lookup, port-preserving plugin rewrite) execute as assertions and
    report which behaviours changed.

### CUJ 3: Add a plugin without breaking the Compose split

*   **Given**: A developer adds a plugin with volumes, causing
    `docker-compose.override.yml` to be regenerated with a new
    `--- PLUGIN VOLUMES START ---` block.
*   **When**: They run the backend suite.
*   **Then**: The test asserts that `docker-compose.yml` is unchanged from its
    committed form, that the override contains the new volume block, and that
    the two markers still delimit plugin-owned content.

### CUJ 4: Catch a broken plugin page link before it ships

*   **Given**: A developer edits a plugin page under `plugins/<id>/pages/` and
    introduces a relative link such as `tasks.html`.
*   **When**: They run the suite.
*   **Then**: A test asserts that every internal page link resolves to a routed
    page slug, and the failure message shows the offending file and the
    expected full URL form.

### CUJ 5: Verify the deployment is untouched by the test run

*   **Given**: The core test environment runs the suite.
*   **When**: The suite completes.
*   **Then**: The test deployment's container, image tag and filesystem are
    identical to their pre-run state. The suite never touches
    `/home/naked/games/SDCodex`, never runs `docker compose up` or `docker
    compose build` in the core tree, and never retags `sdcodex:latest`.

## Alternatives Considered

### Alternative A: Docker-based integration tests

*   **Pros**: Exercises the real container, the real compose resolution and the
    real port bindings — the exact layer where the recorded rebuild flaw lived.
*   **Cons**: Requires a Docker daemon in CI. Directly conflicts with the
    project rule that the test deployment must never be modified, because the
    natural implementation is to run compose against that same directory and
    image. Slow, and the failure modes it would catch are already reachable
    without a daemon.
*   **Reason for Rejection**: Rejected by author: the daemon requirement and the
    collision with the untouchable test deployment outweigh the fidelity gain.
    The pure-logic seams this suite targets can be tested without a daemon.

### Alternative B: Extend the Python standard library `unittest` only

*   **Pros**: No new dependency at all. The backend is already Flask, so
    `unittest` plus `app.test_client()` covers HTTP handlers. Smallest possible
    install footprint.
*   **Cons**: `unittest` has no fixtures, no parametrisation and no assertion
    rewriting. The port-resolution scenarios would be nine near-identical test
    methods with copy-pasted setup, which is how suites become unmaintained.
*   **Reason for Rejection**: Rejected by author: the nine-scenario
    parametrisation and the fixture needs across a multi-directory test tree
    justify `pytest`; the dependency is already conventional for Flask projects.

### Alternative C: Single-language suite (Python only, mock the frontend)

*   **Pros**: One runner, one command, one CI job. Simplest possible setup.
*   **Cons**: The frontend has real logic worth testing — the sidebar
    hover-expand and pin behaviour, the `baseModelFromPath` fallback chain, the
    `fanIcon` glyph fallback, the backend-first-with-localStorage-fallback
    pattern in `lib/backend.ts`. Mocking these in Python tests the mock, not
    the code.
*   **Reason for Rejection**: Rejected by author: the frontend's fallback chains
    are exactly the logic that broke silently in the past, and a Python mock
    would not exercise them.

### Alternative D: Commit the test suite to the core repository

*   **Pros**: Tests travel with the code. CI runs them on every push.
*   **Cons**: The project's stated convention is that `testing/` is a sibling
    repository that is never pushed into core, and that the test deployment
    directory must never be edited. Adding a test suite to core risks the
    suite and the deployment sharing a directory, which is the exact
    arrangement the project rules forbid.
*   **Reason for Rejection**: Rejected by author: the sibling-repo convention
    and the never-edit-the-test-deployment rule both point away from committing
    tests into core.

## Open Questions

*   **Language**: Is the sibling `testing/` repository written in Python, or
    should it be Node? A polyglot suite needs two runners and two CI steps.
*   **Scope of the port-precedence tests**: `_resolve_ports()` reads live
    Docker state. How much of that is stubbed — the Docker SDK client only, or
    the container inspection as well?
*   **Frontend test runner**: Vitest matches the Vite toolchain and avoids a
    second bundler, but the frontend has no test dependency of any kind today.
    Is adding Vitest acceptable, or should frontend coverage stay limited to
    pure-function checks that can run under Node's own test runner?
*   **CI host**: Should the suite run on every push to `upstream/main`, or only
    on release? MEMORY.md's release workflow currently gates on
    `tsc --noEmit` and `npm run build` alone.
*   **Coverage floor**: What branch-coverage percentage, if any, should block a
    merge? A hard floor on a suite that starts empty tends to get ignored.
*   **Plugin coverage**: Do plugin repos (Gallery, GalleryDL, RemBG,
    ComfyCaption) get their own suites in their own repositories, or does the
    sibling suite reach into them? They are separate Git repositories with
    separate release cycles.

---

## Notes for the drafting phase

*   The production code is not being restructured for testability. Where a
    function is not currently reachable from a test, the question is whether it
    can be called with injected inputs — not whether it should be refactored.
*   `_interp` already loops to a fixed point. Whatever the implementation plan
    proposes must not reintroduce a single-pass outer-first resolution.
*   The compose split has explicit markers (`--- PLUGIN VOLUMES START ---`,
    `--- PLUGIN ENV START ---`). Tests should assert on those markers rather
    than on file contents, so regeneration does not produce false failures.
*   Plugin pages are embedded as iframes at
    `/api/plugins/<plugin-id>/page/<page-slug>`. Relative links inside plugin
    HTML do not resolve; the full route is required.
*   `app/package.json` has no `test` script today, so adding one is a change to
    a file the release workflow already depends on.

*Drafted with EGM*
