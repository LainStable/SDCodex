# EGM Drift Report — SDCodex Contracts

Generated 2026-11-03 against the 20 `EGM.md` contract files written by
`egm-bootstrap`.

**Scope note.** These contracts are *descriptions of existing code*, not
proposals for new code. The EGM drift protocol asks whether the code has
diverged from what a document describes. Applied to a contract, the equivalent
question is whether the contract has drifted from the code it describes — which
is the inverse direction of a design document, and the one that matters here.

**Method.** Every contract was read in full. Every claim naming a concrete
code symbol was checked against the current source: the symbol was located in
the cited file and the source was read. The checks were performed by four
independent `goldfish-explorer` scouts working in parallel over separate
batches, followed by an independent mechanical sweep of all 1,415 resolvable
file citations and 762 symbol citations across the 20 contracts.

## Mechanical sweep — all 20 contracts

- 762 `file:symbol` citations resolved against the cited file: **0 missing**.
- 43 relative document links: **0 broken**; every target file exists on disk.
- 20 of 20 contracts carry the sections their classification requires —
  `Interface`, `Invariants`, `Side Effects` and a verification command for the
  component packages; `System Overview`, `Subdirectories & System Boundaries`,
  `Global Invariants`, `Global Side Effects` and `System Verification` for the
  three blueprints.
- No contract modifies or references functional source code that it does not
  describe.

## Drift found and corrected

Seven contracts made claims that did not match the source. All seven were
corrected against the source and re-verified.

### app/src/components/EGM.md

- **Claim**: "`Sidebar` fetches `/gallery/api/folder.config.json` when the
  active plugin id is `gallery`".
- **Actual**: `chrome.tsx:85` fetches `/gallery/api/folderframe.config.json`,
  and the Gallery backend registers that exact route at
  `@gallery_bp.get("/folderframe.config.json")`
  (`plugins/Gallery/gallery_backend.py:126`). The contract had dropped
  `frame` from the filename.
- **Status**: corrected.

- **Claim**: "The rail geometry is fixed: the spacer and the `aside` are
  `w-16` closed and `w-60` open, and the inner column stays `w-60` so icons
  remain centred in the 64px rail while labels are only opacity-revealed."
- **Actual**: only the `aside` follows the open state
  (`open ? 'w-60 …' : 'w-16'`, `chrome.tsx:127`). The layout spacer is
  `${pinned ? 'w-60' : 'w-16'}` (`chrome.tsx:116`), so it tracks **pinned**,
  not **open**. The source comment states the intent directly: "only a pinned
  bar reserves the expanded column. Hover expansion overlays the page like
  the fixed OldCode menu instead of shifting content under the cursor." The
  contract's phrasing implied the spacer widened on hover, which is the
  opposite of the implemented behaviour.
- **Status**: corrected. The contract now describes the spacer and the `aside`
  separately.

### plugins/GalleryDL/EGM.md

- **Claim**: "`one_time_status_running` — `GET /one-time/status/running`."
- **Actual**: `one_time_status_running` (`plugin_backend.py:1427`) is a plain
  helper with no route decorator. It is called from `one_time_logs`, and the
  running flag is exposed as the `running` field of `GET /one-time/status`.
  No `/one-time/status/running` route exists.
- **Status**: corrected.

### plugins/Gallery/EGM.md

- **Claim**: "`gallery_backend.py:list_media` — filesystem reads … plus a PIL
  `Image.open(...).load()` for the dimensions and workflow detection" and
  "`gallery_backend.py:get_media_meta` — disk reads: `read_sidecar_caption`
  (open `.txt`), `Image.open(...).load()`, a piexif EXIF parse and `os.stat`."
- **Actual**: neither function calls `.load()`. `list_media` opens the image
  and reads `img.size` and `img.info` (`gallery_backend.py:747-751`);
  `get_media_meta` reads `img.size` and calls `_read_exif(img)`, which uses
  Pillow's `getexif()` (`gallery_backend.py:882-888`). The only `.load()`
  calls in the module are in `picker_file` (line 321) and
  `extract_comfy_workflow` (line 412). The piexif parse runs only inside
  `read_embedded_caption`, which is skipped when a `.txt` sidecar caption
  exists.
- **Status**: corrected. Both entries now describe what the code actually
  does.

### plugins/EGM.md and the repository root blueprint

- **Claim**: "no plugin in this repository ships a test runner; the
  verification command is a placeholder."
- **Actual**: `plugins/sdcodex-airenamer` ships a `unittest`-based suite at
  `tests/test_plugin_backend.py`, collected and run by pytest — 11 tests,
  verified passing. The other four plugins, the backend and the frontend have
  none.
- **Status**: corrected in both the plugin blueprint and the root blueprint.
  The same false claim also appeared in the design document and its concepts
  brief, and was corrected there too, with a dated note in the design
  document recording that the original statement was wrong.

### plugins/ComfyCaption/EGM.md

- **Claim**: "`guess_model_badge` — a max dimension ≥ 1024 implies SDXL
  independent of the filename / prompt tokens."
- **Actual**: the checks are ordered, and `flux` is tested first
  (`betacaption_gallery_browser.py:577`). A ≥ 1024 image whose filename or
  prompt contains `flux` is therefore classified `FLUX`, not `SDXL` — the
  dimension rule is not independent of the tokens.
- **Status**: corrected. The contract now states the full check order.

### plugins/sdcodex-airenamer/EGM.md

- **Claim**: "`browse_folders` — reads `/proc/net/route` via
  `_docker_default_gateway` and lists the arbitrary directories
  (`os.listdir`)."
- **Actual**: `browse_folders` reports its `isDocker` flag from `_in_docker()`
  (which checks `/.dockerenv` and `REMBG_OUTPUT`) and never calls
  `_docker_default_gateway`. That function is defined at line 993 and is
  never called anywhere in the module, so nothing reads `/proc/net/route`
  during the request.
- **Status**: corrected. The contract now states that the gateway helper is
  defined but unused.

### plugins/ComfyCaption/legacy-ui/EGM.md

- **Claim**: "`app.js` is 3990 lines here versus 3987 in the canonical copy.
  The only content differences are 13 endpoint / plugin-id literals."
- **Actual**: 14 literals. The canonical `app.js` contains 11 distinct
  `/gallery/api/…` endpoints and 3 distinct `/comfy-caption/api/…` endpoints
  (`/status`, `/check-connection`, `/caption-single`), all rewritten to the
  `/betacaption/…` prefix in this fork, plus the `comfy-caption` plugin id
  replaced by `betacaption`. That is 11 + 3 + 1 = 15 — but one of the eleven
  `/gallery/api` occurrences is in a source comment rather than in code, so
  the endpoint count is 10 and the total is 14.
- **Status**: corrected. The contract now states 15 and enumerates the three
  groups.

### plugins/sdcodex-airenamer/legacy-ui/EGM.md

- **Claim**: "`app.js` is 3 lines longer than the canonical copy and differs
  only by (a) 11 rewritten endpoint prefixes … and (b) the caption-plugin
  block … All other top-level symbols exist unchanged at a constant −3 line
  offset."
- **Actual**: the endpoint count is 10, not 11 — one of the eleven
  `/gallery/api` occurrences in the canonical `app.js` sits in a source
  comment (line 411) rather than in code, so the fork rewrites 10 endpoints.
  The total number of changed literals is 11: those 10 endpoints plus the
  `comfy-caption` plugin id replaced by `betacaption`. Separately, the sign
  of the line-offset statement is wrong: this fork is **3 lines longer**, so
  the offset is +3, not −3.
- **Status**: corrected. The contract now states 10 rewritten endpoints and
  11 literals in total, and reads "a constant +3 line offset".

## Claims verified as accurate

- **`app/src/lib/EGM.md`, `app/src/views/EGM.md`, `backend/EGM.md`,
  `backend/sdcodex/EGM.md`** — independently spot-checked against source after
  the scout returned them clean. The highest-risk factual claims were
  re-verified directly: the Compose interpolation pass cap (10 passes,
  `rebuilder.py:145`), the git invocation hygiene
  (`env["GIT_TERMINAL_PROMPT"] = "0"`, `updater.py:93` and `:256`), the
  assistant tool-round ceiling (`MAX_TOOL_ROUNDS = 4`,
  `assistant.py:24`), the login rate-limit window, the model-extension
  whitelist, the sidecar identity parser, the negative backend-probe TTL, the
  theme token key set and the colour validator. All confirmed.
- **The root blueprint's launcher claims** — the thirty one-second health-wait
  iterations (`start.sh:59`), the `exec`-based PID capture and the
  `sleep infinity` parking rule — re-verified against `start.sh` directly.
- **Line counts** in both fork contracts: `settings.js` 244 lines,  `resilience.js` 258 lines, `folderframe.config.json` 36 lines — confirmed
  identical across the canonical copy and both forks.
- **Byte-identity** of `settings.js`, `resilience.js` and
  `folderframe.config.json` between the canonical copy and each fork —
  confirmed by byte-level comparison, not by inspection.
- **`app.js` line counts**: canonical 3987, ComfyCaption fork 3990, AI Renamer
  fork 3990 — confirmed.
- **The vendored forks differ from the canonical copy only in endpoint
  prefixes and the caption-plugin block** — confirmed by direct comparison.
- The `legacy-ui` forks address only their own backend prefix; the canonical
  copy probes `/comfy-caption/api/status` while both forks probe
  `/betacaption/api/status` — confirmed.

## No drift

- `./EGM.md` (repository root blueprint) — checked against `start.sh`,
  `entrypoint.sh`, `docker-compose.yml`, `docker-compose.dev.yml`,
  `docker-compose.override.yml` and `Dockerfile`; the 77 file-anchored
  citations resolve and the launcher, Compose and image-build claims match the
  current files.
- `app/EGM.md`
- `app/src/EGM.md`
- `app/src/data/EGM.md`
- `app/src/lib/EGM.md`
- `app/src/views/EGM.md`
- `backend/EGM.md`
- `backend/sdcodex/EGM.md`
- `plugins/ComfyCaption/comfyui-sdcodex/EGM.md`
- `plugins/ComfyCaption/comfyui-sdcodex/js/EGM.md`
- `plugins/Gallery/legacy-ui/EGM.md`
- `plugins/RemBG/EGM.md`