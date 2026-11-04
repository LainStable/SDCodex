# Stage 8 — Intermediate Zoom Out Review

**Target:** `docs/designs/automated-test-suite.md` (815 lines, full file)
**Standard:** `resources/document_standards/zoom-out-standard.md`
**Reviewer:** `egm-zoom-out` (Skeptical Architect)
**Context:** the three prior stage reports, plus `AGENTS.md`, `MEMORY.md`, `rebuilder.py`, `__init__.py`, and further source the reviewer opened independently

---

## Verdict

**Do not proceed.** The design has not moved since Stage 5: it still contains
the four false claims Stage 5 proved false, still states its placement rules
three mutually inconsistent ways, and still justifies itself with an incident
that no longer exists in the code. Stages 6 and 7 added volume, not
resolution.

**But the framing itself is now wrong, and neither earlier report says so
plainly.** The document's title, Overview, Problem statement and Goals all say
*"this design adds an automated test suite to SDCodex."* That is the wrong
frame. Three of the five proposed test targets are **wrong at the API level**,
and the fourth asserts a defect that has **already been fixed** in the
installed plugins. The document is not a design for a test suite; it is a
design for a suite built around a snapshot of the codebase taken from
`MEMORY.md` prose, and the codebase has moved since.

---

## Consolidation — five root causes

The ~42 critic findings and ~25 zoom-out/comprehension findings reduce to
five root causes:

| Root cause | Prior coverage |
|---|---|
| **R1. Placement incoherent** (suite in `testing/`, tests core, writes into the protected tree, no revision binding, no CI-able unit) | Stage 5 B1/M4 · Stage 6 #1/#2/#12 · Stage 7 B1/B2 + 4 Majors |
| **R2. `create_app()` is not the factory the design assumes** (plugins, probe thread, download workers, DB precedence) | Stage 5 B2/M5 · Stage 6 #5/#10/#11 · Stage 7 "isolation claim" |
| **R3. Factual claims about the code are false** (`_docker_client`, `baseModelFromPath`, `me.stop()`, the Dockerfile premise) | Stage 5 M1/M2/N1 · Stage 6 #6/#7 · Stage 7 B3 + M |
| **R4. The suite would not catch the failure it claims** (rebuild path excluded; already-fixed defect) | Stage 7 B3 · *(Stages 5 and 6 missed this entirely)* |
| **R5. Specification hygiene** (no Risks section, duplicated scope, decision tracking, quantifiers) | Stage 6 #4 · Stage 7 structural/style findings |

Two further root causes in R3's family, in code no earlier report opened:

- **R6 — the frontend targets are not the functions the design names.**
- **R7 — the plugin page-link check is built on a wrong identifier model and
  would pass vacuously.**

### Severity adjudication

The placement problem is **correctly a Blocker**, and Stage 6's "Major" is the
wrong reading. Placement is not a documentation inconsistency — it is the
premise that determines whether CUJ 1 is satisfiable, whether CI has a unit,
and whether the suite reads the code being changed. A Major would allow
implementation to start and produce a green suite that tests the wrong tree,
which is the specific false-green failure the design exists to prevent. Stage 6
rated it Major because the naive reader could not *resolve* the inconsistency;
the naive reader's inability to resolve it is itself the evidence that it is a
Blocker.

---

## Blocker

### B1 — The document's own §"Placement Rules" contains the correct answer; the architecture ignores it

**Sections:** "Where the suite lives" (164–212), "Placement Rules for the
Suite's Own Files" (728–783), Alternatives B (384–400), CUJ 1/5.

The document contains two incompatible architectures and argues for the wrong
one:

- **Architecture X (the specification half).** Suite lives in `testing/`; tests
  the *core* tree by path; needs `SDCODEX_CORE_ROOT`; cannot run in a deployed
  instance; has no CI-able unit; the plugin check reaches into plugin repos
  from outside; the frontend runner must be resolved via `npx` to avoid the
  manifest.
- **Architecture Y (the Placement Rules half).** The suite's own files are
  additions to `testing/app/src/lib/` — *inside* the deployed application
  tree; `testing/app/package.json` is read by the image build; the design's
  own rule forbids writing there; the resolution is "they are inert".

The Placement Rules section is the only place the author reasons carefully
about the problem, and it produces two correct conclusions the specification
half then contradicts: (a) the frontend test files *do* land in the deployed
tree, and (b) the runner choice has image consequences. Both are applied to
the wrong tree.

**The resolution the document already contains, stated once:**

> The suite lives in **core** (`backend/tests/`, `app/src/**/*.test.ts`), beside
> the code it tests. The **deployed** tree is a separate checkout and is never
> written to. The only core-tree changes are (i) a `test` script and runner
> entry in `app/package.json`, (ii) `backend/requirements-test.txt`, (iii) one
> Dockerfile line if a runner dependency would otherwise enter the production
> image. Because `docker-compose.yml:28` mounts the repo at `/app`, those
> additions are visible inside the container as source files — inert, exactly as
> the design argues for `testing/app/src/` — but they are **not** an edit to
> the deployed *directory*, which is a separate checkout.

This model satisfies CUJ 1 literally, gives CI a unit (a core checkout *is*
the unit), removes the `SDCODEX_CORE_ROOT` indirection and the whole
import-resolution problem, removes the dependency-sourcing problem, removes
the revision-binding problem by construction, and makes the "one command"
real.

**What it costs:** the suite's files appear in the core repository and in the
container's `/app` mount. The Placement Rules section already establishes that
this is runtime-inert. The cost is a one-line `Dockerfile` change to keep the
runner out of the production image — which the Non-Goals currently forbid.
That prohibition is the thing to reopen, not the placement.

**Severity:** Blocker. Everything else is downstream of this.

### B2 — The suite's core targets are wrong at the API level in three of five cases

**Sections:** "The frontend suite: pure functions only, no DOM" (306–327),
items 10–13 (677–716), item 11 (688–696).

Verified against source:

| Target | Design's claim | Source reality | Verdict |
|---|---|---|---|
| `lib/categories.ts` | maps API types to folder categories | `categories.ts:46–58` — `folderForModelType`, `accentColor`; pure, exported | **Correct.** Item 10 is implementable. |
| `lib/scan.ts` — "the `baseModelFromPath` fallback chain" | resolves sidecar → safetensors header → path tokens | `scan.ts:317–329` `baseModelFromPath` is a **path-token regex matcher only**. The chain is `resolveRecordBaseModel` (`scan.ts:335–379`), `async` and bound to IndexedDB, localStorage and `FileSystemDirectoryHandle`. The sidecar half is `baseModelFromSidecar` (`scan.ts:150`) — **not exported**. The header half is `baseModelFromMetadata` (`scan.ts:66`) — **exported and pure**. | **Wrong.** Item 11 pins a precedence the named function does not implement. |
| `lib/backend.ts` | backend-first fallback; negative probe cached "for the documented interval" | `backend.ts:5–33` — `NEGATIVE_TTL_MS = 2_000`; `call()` throws `backend unreachable`; the cache is **module-level** (`let cached`, `cachedAt`) with `resetBackendProbe()` (`backend.ts:30`) as the only reset. | **Partly wrong.** The interval is 2 s and is not in the design. Because the cache is module-level, the caching test is **order-dependent** unless `resetBackendProbe()` is called between tests. |
| `components/fanIcon.tsx` | alias-table resolution, underscore→hyphen normalisation, single-code-point rendering, plugin-initial fallback | `fanIcon.tsx:4` `ICON_ALIASES` and `:50` `ICON_PATHS` are **module-private**; only `FanIcon` (`:80`) is exported. The underscore→hyphen rule (`raw.replaceAll('_','-')`) lives *inside* the component. | **Wrong, and structurally impossible as specified.** Asserting alias resolution requires either rendering the component (needs a renderer — excluded by the design's own "no DOM" constraint) or exporting internals (a production change the Non-Goals forbid). "A single-code-point value renders as that glyph" is a *rendering* assertion. **Item 13 is unimplementable as written.** |

**Consequence.** The stated frontend boundary — *"pure functions only, no
DOM"* (306) — is unachievable for two of four targets, and has never been
checked against the code. Item 13 needs a renderer; item 11 needs either an
export change or an async, I/O-bound orchestrator.

**The fix, in the design's own idiom (reuse, not invention).** The genuinely
pure, already-exported frontend units are `categories.ts`
(`folderForModelType`, `accentColor`), `scan.ts` (`baseModelFromPath` and
`baseModelFromMetadata` — two separate pure functions), `backend.ts`
(`backendAvailable` + `resetBackendProbe`, with the 2 s TTL stated), and
`civitai.ts` (pure parsers, unexamined by any reviewer).

The **fan icon fallback** — the one frontend behaviour with a documented
real-world incident (`MEMORY.md:178–195`) — is a React *rendering* behaviour.
Either drop it to the manual browser checks, or extract the resolution into an
exported pure function `resolveIcon(icon, name) → {kind, glyph}` and test that.
Option (b) is a few lines in `fanIcon.tsx` and is the single highest-value
frontend change in the review: it converts the one behaviour with a real
incident into a testable unit.

### B3 — The suite would not catch the failure it exists to catch, and the motivating incident is already fixed

**Sections:** "The Problem" (36–41), CUJ 2 (102–108), "The backend suite"
(293–297), Goals (70–76).

Verified: `me.stop()` does not exist anywhere in `backend/`. The string
`"stopping old self"` now appears only at `swap_helper.py:87` — inside the
one-shot helper container, which is the *fix* recorded at `MEMORY.md:25–31`.
The Problem statement describes a **historical** defect the current
architecture was built to eliminate, while the suite explicitly excludes the
code where any recurrence would live.

**This is the framing failure.** The document presents a *past* defect as the
*present* justification for a suite that *cannot* address it. The right root
problem is:

> The rebuild path has **no automated verification of any kind**, and it is the
> one path where a failure is destructive. Two pure helpers in that path
> (`_interp`, `_resolve_ports`) have been silently rewritten twice — once with
> a single-pass regex that broke every port mapping, once with a precedence
> inversion that recreated on 5000 and ignored a `.env` change. Both
> regressions were caught by hand, after shipping. The suite pins the pure
> helpers because they are where silent regressions have actually occurred;
> the Docker half remains manual because it requires a daemon the project's
> rules forbid touching.

That framing is honest, is supported by `MEMORY.md:32–47`, and makes the
design's actual value legible: **two pure functions in a destructive path have
been rewritten twice under manual testing, and neither rewrite has a
regression test.**

The document should also state plainly what remains uncovered and why: the
helper launches but crashes before swapping; the sibling is healthy but
missing runtime configuration; the old container is removed while the new one
does not serve the expected host port; stale sibling/helper containers
conflict with later runs.

### B4 — The plugin page-link check is built on a wrong identifier model and would pass vacuously

**Sections:** item 8 (658–666), "Plugin page links" (341–350), CUJ 4 (120–127).

The design says *"Walk `plugins/<id>/pages/` in the core tree."* **`<id>` is
not the directory name.** Verified across every installed plugin:

| Directory | Manifest `id` |
|---|---|
| `plugins/GalleryDL/` | `gallery-dl` |
| `plugins/sdcodex-airenamer/` | `betarenamer` |
| `plugins/ComfyCaption/` | `betacaption` |
| `plugins/RemBG/` | `rembg` |
| `plugins/Gallery/` | `gallery` |

The core resolves this correctly — `updater.plugin_path(plugin_id)`
(`updater.py:513–525`) walks the plugins directory, reads each manifest and
matches `mf.get("id", item) == plugin_id`, with the docstring *"Install dir for
a plugin id (matches manifest, not dirname)"*. `list_installed()`
(`updater.py:528–572`) does the same.

**The design reinvents this and gets it wrong** — a textbook Zoom-Out
Standard §4 reuse failure no prior report caught, because none opened a
plugin manifest. Item 8 should use `updater.list_installed()` and walk
`p["path"]` using `p["id"]` for the URL prefix.

**It would also pass vacuously.** `plugins/*` is gitignored
(`.gitignore:56–57`); in a fresh clone `plugins/` contains only `.gitkeep`.
The check would find no HTML and pass — the worst outcome against the *"make
a red result meaningful"* goal.

**Third: the defect it targets is already fixed.** `MEMORY.md:227` records
that GalleryDL's task page was fixed to use full routed URLs, and
`plugins/GalleryDL/pages/tasks.html:57` indeed uses
`/api/plugins/gallery-dl/page/oauth` — the full routed form, with the
correct **manifest id**, not the directory name.

**What the check should assert:** for every installed plugin, every
`nav_items[].page` and `settings[].page` in the manifest has a
`pages/<page>.html` file, and every internal `href` resolves to
`/api/plugins/<manifest-id>/page/<existing-slug>`. That is the AGENTS.md
contract, it is checkable against `list_installed()` + `read_manifest()` +
`api_v1._PAGE_RE`, and it would catch the *actual* class of defect — a
manifest pointing at a renamed page — rather than a relative link that has
already been fixed.

---

## Major

### M1 — `swap_helper.py` is an unstubbed Docker surface that performs the irreversible operation

**Sections:** "The Docker SDK client is stubbed at one seam" (299–304), CUJ 5,
Alternative C.

`swap_helper.py:55–90` stops the old container, recreates the sibling **with
ports**, renames old→`sdcodex-old` and final→live name, and removes the old
container. Every one is a **destructive** Docker operation — and
`swap_helper.py:63` builds its own `docker.DockerClient`, outside the seam
the design names. **The most dangerous Docker code in the repository is
outside the patched seam.**

This needs no daemon to fix, because CUJ 5 is a *safety* property and safety
properties should be asserted, not assumed. Two cheap, daemon-free assertions:
(a) the suite asserts `swap_helper.main` is never invoked and
`SWAP_SPEC_JSON` is unset; (b) an environment-safety test records Docker
container names, images and ports before and after and fails on any change to
protected resources — skipping loudly, never silently, if the daemon is
unavailable. This converts CUJ 5 from a promise in prose into a checked
property.

Also: narrow the `_docker_client()` claim to *"the only Docker client
constructor on the app side"*, and add the `swap_helper` case to the manual
checks, which already list the blue-green swap as hand-verified.

### M2 — The "real app, injected seams" claim is false in a way that makes the HTTP tests assert the wrong thing

**Sections:** "The backend suite: real app, injected seams" (258–270), item 3
(569–597), item 6 (629–646).

Stage 5 B2 and Stage 7's "isolation claim" are correct that `create_app()` has
side effects. Three additions:

1. **A third thread source.** `download_manager.init_app(app)`
   (`__init__.py:243`) → `DownloadManager.start()` → `ensure_workers()` +
   `ensure_scan_worker()` (`download_manager.py:111–115`). Two more daemon
   threads per test app. The design names none of them.
2. **`plugins_dir()` creates a directory as a side effect.**
   `updater.plugins_dir()` (`updater.py:85–87`) calls `os.makedirs(d,
   exist_ok=True)`. With `PLUGINS_DIR` unset, `root_dir()` resolves to the
   **core checkout root** when `sdcodex` is imported from the core `backend/`
   — exactly what the design's `sys.path` fixture does. `load_plugins` then
   walks the core tree's `plugins/` and imports each plugin's entrypoint into
   the test process, registering Flask blueprints in the shared `sys.modules`.
   **The suite imports the whole installed plugin set into the test process** —
   the collision class AGENTS.md warns about. "The request path is the real
   one" becomes "the request path includes every installed plugin's
   blueprint".
3. **`_secret_key` writes a file.** With `SECRET_KEY` unset,
   `__init__.py:32–62` writes a `.secret_key` file (mode `0o600`) **beside the
   database** — or wherever `SDCODEX_SECRET_FILE` points (`__init__.py:41`).
   Dropping `db_path` in favour of `DATABASE_URL` leaves `db_file` pointing at
   the default path, so the key file lands at `backend/data/.secret_key` —
   **inside the core tree**, violating the design's own NFR.

**The fixture the design needs:** one `app` fixture that sets `DATABASE_URL`
to a `tmp_path` SQLite file, `SECRET_KEY` to a fixed value *and*
`SDCODEX_SECRET_FILE` into `tmp_path`, `SDCODEX_ROOT` to a scratch directory
and `PLUGINS_DIR` to an empty scratch directory — making `load_plugins` a
no-op and `plugins_dir()` harmless — and neutralises the three thread sources
by monkeypatching the module-level functions `updater.load_plugins` and
`updater.start_plugin_probe` to no-ops, which needs no production change.

**What this does not require.** The design's Non-Goals claim *"No refactoring
of production code to add injection points. The seams that the suite needs …
already exist."* That claim is **false**: the seams the suite actually needs
(a plugin-free boot, a probe-free boot, a worker-free boot, an isolated
secret-key path) exist as environment variables and patchable module-level
functions, not as arguments. The design's own argument, applied consistently,
covers this — but its list of "seams that already exist" is the sentence that
forecloses the discussion, and it must be corrected.

### M3 — The Compose-split test asserts guaranteed-true properties and one that cannot be performed

**Sections:** "The Compose split" (329–339), CUJ 3 (110–118), item 7
(648–656).

Stage 5 M6 and Stage 7 agree; confirmed, with one correction. Stage 7's
suggested assertion is right in spirit but **not implementable as written**,
because the marker-delimited region is **not** a YAML document.
`updater.py:1101–1105` writes lines like:

```
      - ${TASKS:-./tasks}:/data/tasks  # [gallery-dl]
```

indented **under** `volumes:` / `environment:` keys that live **outside** the
markers. Slicing between the markers yields a bare list fragment that is not
independently parseable.

**The assertion that is both meaningful and checkable:**

1. `docker-compose.override.yml` parses as valid YAML **as a whole**.
2. Every line carrying a `# [<plugin-id>]` tag lies between the markers —
   never outside them, never in `docker-compose.yml`.
3. Every tagged volume line, after interpolation, appears in
   `services.sdcodex.volumes`; every tagged env line appears in
   `services.sdcodex.environment`.
4. `docker-compose.yml` contains no `# [` tag and no marker — a genuine
   contract, since the file is tracked and committed.

**On byte-identity:** Stage 5 said it "is not a test the suite can perform"
because `HEAD` would be the wrong tree. That is only true under the current
placement. In a core-owned suite, `git diff --quiet -- docker-compose.yml` in
the core tree is exactly right, because the point is *"the runtime never
wrote into a tracked file"*. This is a **dependency on B1, not an independent
defect**.

**CUJ 3 has a third assertion nobody flagged.** *"the override contains the
new volume block"* requires knowing what the block should be. The mechanism
already exists: `updater.apply_volume_config(manifest, volume_values)`
(`updater.py:1063–1121`) is importable and callable with a synthetic
manifest, and writes to `override_path()`, which is `root_dir()`-relative and
therefore redirectable via `SDCODEX_ROOT`. The test can point `SDCODEX_ROOT`
at a temp directory, call `apply_volume_config` with a synthetic manifest, and
assert the resulting file satisfies properties 1–4. **That is a round-trip test
of the real generator, using an existing seam** — and it replaces the current
test's assertions about a file nobody wrote. No prior report proposed this.

### M4 — The nine port scenarios are never stated, and one cannot be tested as described

**Sections:** CUJ 2 (102–108), item 5 (615–627), "The Problem" (43–49).

Confirmed and extended: `MEMORY.md:44–47` names all nine; the four tiers are
in `rebuilder.py:612–624`. The document says *"the nine scenarios previously
only argued about"* (108) and *"the nine documented scenarios"* (620) — using
"documented" as if the document contained them. It does not.

Beyond stating them, one of the nine is **not a unit test as described**.
Item 5 covers *"a missing self-lookup"*. The self-lookup is
`_old_host_port()`, which reads a container's live `HostPort` via the Docker
SDK. The function under test takes `live_port` as a **parameter** — so the
self-lookup has already happened *before* `_resolve_ports` is called. That
scenario is a property of the **caller**, not of `_resolve_ports`.

This exposes the seam confusion Stage 6 #7 flagged but nobody resolved:
*which* function performs container inspection? Answer: `_old_host_port`
(`rebuilder.py:349`), `_container_started_at` (`:596`) and `_host_project_dir`
(`:283`) — **not** `_resolve_ports`.

**A substantive correction no prior report made:** `_resolve_ports` is **pure**
given its six parameters — it contains no Docker reference at all. Item 5's
*"`_docker_client` is monkeypatched to a fake so no daemon is contacted"* is
**dead code**, and the "Docker stubbing depth" open question is answered by a
seam the port tests never touch. The Docker-dependent functions are
`_old_host_port`, `_container_started_at` and `_host_project_dir` — and those
are **not in the plan at all**.

**The right reframe of the backend suite, using existing seams:**

- `_interp(value, env)` — pure, directly called. (Correct as designed.)
- `_resolve_ports(port_specs, live_port, startup_env, file_env, env_mtime,
  started_at)` — pure given inputs, **no Docker**. The nine scenarios reduce to
  eight port cases plus one `_old_host_port` case.
- `_old_host_port(client, container)` / `_container_started_at(container)` /
  `_host_project_dir(client, container)` — take a client and a container as
  arguments, so they are testable against **fake container objects** with no
  monkeypatch at all. The design's phrase *"the container-inspection logic is
  exercised against fake container objects"* (303) is **true** — but it is true
  for *these* functions, and the design never names them or puts them in the
  plan.

### M5 — The frontend runner decision is left open against the design's own verification statement

**Sections:** "Open Questions" (147–154), "The frontend suite" (323–327),
item 9 (668–675), "Placement Rules" (765–783), Verification Plan (785–801).

- **The Placement Rules premise is false:** `Dockerfile:9` copies the **core**
  `app/package.json`, so a runner in `testing/app/package.json` never enters
  the image. The argument about "a real increase in image size and attack
  surface" concerns a tree the image never reads.
- **`node --test` does not run TypeScript.** It needs
  `--experimental-strip-types` (Node ≥22.6) or a build step. The Verification
  Plan's claim that *"the frontend tests import TypeScript modules directly
  through the runner's transform, so `npm run build` is not a prerequisite"*
  is true of Vitest and **false** of `node --test` without the flag.
- **`node --test` also does not do JSX.** `fanIcon.tsx` needs a JSX transform
  regardless — another reason item 13 is not implementable under "no DOM".
- **The "removes the problem outright" claim is backwards under core
  placement.** There the runner *does* enter the production image unless
  `Dockerfile:10` gains `--omit=dev` (or the runner is invoked via `npx`
  without a manifest entry). The design's Placement Rules reasoning is correct
  **for the core placement** — it just applies it to the wrong tree.

**Recommendation:** decide the runner once. **Vitest** — it matches the Vite 8
+ TypeScript toolchain already in `app/package.json`, transforms TS and TSX,
needs no DOM for pure functions, and the production-image objection disappears
once the premise is corrected. Under core placement, keep it out of the image
with `npm ci --omit=dev` in `Dockerfile:10` — a one-line change the current
Non-Goals forbid and should permit explicitly.

**This finding is small; its location is the point.** It is the *fourth* place
the same runner decision is made (open question → architecture → implementation
item → Placement Rules → Verification Plan). It should be made once.

---

## Nit

- **N1** — The `no_network` fixture would not block what the design's NFR
  forbids, and would break what it protects. `api_v1.py:52` uses module-level
  `requests.get`; `updater._git()` is a `subprocess.run`; `socket.socket` is
  used by the Flask test client and pytest itself. `pytest-socket` would not
  catch `git ls-remote` either. The pragmatic fix: claim a narrower,
  checkable guarantee, and — the part that actually prevents the traffic —
  point `SDCODEX_ROOT` and `PLUGINS_DIR` at empty scratch directories so
  there is nothing to probe.
- **N2** — `pytest-cov` instruments every import, against the design's own
  constraint that *"the suite must complete in seconds"*. Qualify to a Nit;
  drop it from release 1 and keep the Future Improvements entry.
- **N3** — The plugin check is `testing/backend/tests/test_plugin_page_links.py`,
  a pytest module in the backend stage's directory, so it **already runs in
  the backend stage**. The `--plugin-only` flag and the diagram's third box
  describe a stage that does not exist. Under B1's resolution the natural
  home is `backend/tests/test_plugin_page_links.py` — one directory, two stages.
- **N4** — The pipeline diagram draws `+----+----+----+` (four columns) around
  three boxes, and the invocation is stated two ways (*"from anywhere"* vs
  *"resolving the repository root from the script's own location"*).
- **N5** — `run_tests.sh` inherits a duplication problem that only exists
  because the suite is in the wrong tree: it must resolve the core root, the
  core's `backend/` and `app/` separately, translate paths for each runner and
  hand each a different root than its own. Under B1's resolution the script
  becomes `cd backend && pytest; cd ../app && npm test; combine`. **The script's
  awkwardness is evidence, not a detail.**

---

## What the earlier passes missed — consolidated

1. **`fanIcon.tsx` is a React component with module-private tables — item 13 is
   unimplementable** (B2).
2. **`baseModelFromMetadata` is exported; `baseModelFromSidecar` is not** — so
   the *exported* half of the fallback chain is testable and the *other* half
   is not, the opposite of the shape the design assumed. This also corrects
   Stage 5's own proposed fix.
3. **`backend.ts`'s probe cache is module-level state** — the caching test is
   order-dependent unless `resetBackendProbe()` is called (B2).
4. **The plugin directory name ≠ the plugin id in every installed plugin** —
   item 8's `plugins/<id>/pages/` is wrong; `updater.list_installed()` is the
   existing seam that resolves it. No prior report opened a plugin manifest.
5. **The GalleryDL relative-link defect is already fixed** — so item 8's
   justification is stale (B4).
6. **`swap_helper.py` builds its own Docker client and performs the destructive
   operations** — the "one seam" claim misses the most dangerous Docker surface
   in the repo (M1).
7. **`_resolve_ports` is pure and never touches Docker** — item 5's
   monkeypatch is dead code, and the container-inspection functions the design
   *claims* to exercise are not in the plan at all (M4).
8. **`download_manager.init_app` starts two more threads** — a third side
   effect of `create_app()` that Stage 5 B2 missed (M2).
9. **`plugins_dir()` calls `os.makedirs`** — so `create_app()` in a test can
   *create* a directory in the core tree (M2).
10. **`_secret_key` writes a key file beside the DB** — dropping `db_path`
    relocates that write into the core tree unless `SDCODEX_SECRET_FILE` is set
    (M2).
11. **`apply_volume_config` is importable and redirectable via `SDCODEX_ROOT`** —
    a round-trip test of the real Compose generator (M3).
12. **`updater.plugin_path` / `list_installed` / `read_manifest` already exist**
    and encode the manifest-id↔directory mapping the routing check needs (B4).
13. **The `testing/` sibling does not exist in this checkout at all**, and is
    gitignored (`.gitignore:12`) — the design's stated environment is not
    reproducible from the document (B1).

---

## Recommended sequence

1. **Settle placement (B1).** Core-owned tests; deployed tree untouched; the
   `Dockerfile` `npm ci` line is the one production change, named explicitly
   in Non-Goals. This dissolves Comprehension #3, #12, #20, Stage 5 M4,
   Stage 7's "revision contract", "CI trigger", "dependency strategy", "one
   command is not enforcement", and the `--omit=dev` sub-problem in M5.
2. **Rewrite the Problem statement (B3).** Replace the fixed `me.stop()`
   incident with the live root problem: two pure functions in a destructive
   path, rewritten twice under manual testing, neither rewrite regression-tested.
   State what remains uncovered and why.
3. **Re-scope the frontend targets to real exports (B2).** `categories.ts`,
   `baseModelFromPath`, `baseModelFromMetadata`, `backendAvailable` +
   `resetBackendProbe` with the 2 s TTL. For the one behaviour with a real
   incident — the icon fallback — extract `resolveIcon()` from `fanIcon.tsx`
   or drop it to the manual list.
4. **Rebuild the backend suite around the seams that exist (M2, M3, M4).** One
   `app` fixture with `DATABASE_URL` + `SECRET_KEY` + `SDCODEX_SECRET_FILE` +
   `SDCODEX_ROOT` + `PLUGINS_DIR`, monkeypatching `load_plugins` /
   `start_plugin_probe`; the three container-inspection functions as the
   missing port-scenario coverage; `apply_volume_config` as a round-trip
   generator test; the nine scenarios stated inline with inputs and expected
   outputs.
5. **Rebuild the plugin check around `list_installed()` (B4).**
   Manifest↔page-file consistency plus link resolution against the manifest
   id, with a loud precondition assertion so it never passes vacuously.
6. **Assert CUJ 5 (M1).** Docker environment-safety test before/after;
   `swap_helper` explicitly out of the automated path.
7. **Then the editorial pass** — decide the runner once (M5), collapse the two
   scope lists into one, add a Risks section carrying real content rather
   than relabelled prose, fix the Open Questions' open/closed markers, delete
   the Placement Rules section's false premise and re-place its correct
   insight, and state the pipeline once.

**The design's core instinct is right and should survive all of this: the
suite should live beside the code, use seams that already exist, avoid Docker
and the browser, and not restructure production code first.** Every finding
above corrects *how* it says that, not whether it should say it.

---

*Drafted with EGM — Intermediate Zoom Out (Stage 8), Skeptical Architect
persona.*
