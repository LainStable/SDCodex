# SDCodex Views (views)

## Overview

`views/` holds the routed screens of the SDCodex frontend. `Core.tsx` carries
the core (non-plugin) surfaces and every floating status panel;
`Explorer.tsx`, `Library.tsx`, `Home.tsx` and `PluginView.tsx` are the four
standalone screens; `Settings.tsx` is the settings view with its per-category
tabs.

## Interface

### core surfaces and floating panels

- [Core.tsx:BootstrapCard] — the blocking auth gate; props `existing`,
  `serverMode`, `serverBootstrap`, `onServerChanged?`, `onDone`.
- [Core.tsx:Home] — the core landing grid; prop `go`.
- [Core.tsx:Queue] — the download-manager view; props `items`, `onRemove`,
  `onClearCompleted`, `onClearAll`.
- [Core.tsx:DownloadFloat] — the floating downloads panel; prop `go`.
- [Core.tsx:PluginTaskFloat] — the floating plugin-task panel; prop `onOpen`.
- [Core.tsx:ScanFloat] — the floating scan/identify panel; prop `onOpen`.
- [Core.tsx:Plugins] — the Plugin Hub page (catalog, update/rebuild, install,
  per-plugin volumes).
- [Core.tsx:STATUS_STYLE] — the status-to-badge-class map for
  `queued|downloading|done|failed|cancelled|paused`.
- [Core.tsx:ServerTask] — the `/downloads/status` row shape.
- [Core.tsx:ProgressBar] — the indeterminate progress bar.
- [Core.tsx:selfUpdateProgress] — `(lines, isLocal) => {steps, active, failed}`.
- [Core.tsx:SELF_UPDATE_DOCKER_STEPS], [Core.tsx:SELF_UPDATE_LOCAL_STEPS] — the
  two self-update step tables.

### screens

- [Explorer.tsx:Explorer] — default export; props `onQueue`, `queuedIds`,
  `ownedIds`, `onOpen`, `searchToken`, `searchText`, `searchSpec`.
- [Explorer.tsx:Props] — the Explorer prop contract.
- [Explorer.tsx:isNsfwImage] — `(img: {nsfwLevel: number}) => boolean`.
- [Library.tsx:Library] — default export; props `onOpen`, `refreshToken?`.
- [Library.tsx:ServerRow] — the backend `/api/library` row shape.
- [Library.tsx:fetchServerRows] — `() => Promise<ServerRow[] | null>`.
- [Library.tsx:fileUrl] — `(absPath: string) => string`.
- [Library.tsx:formatBytes] — `(n: number) => string`.
- [Home.tsx:Home] — default export; props `goModels`, `onOpen`, `onQueue`,
  `queuedIds`, `ownedIds`.
- [Home.tsx:Rail] — the showcase rail shape.
- [Home.tsx:Props] — the Home prop contract.
- [Home.tsx:copyText] — `(text: string) => void`.
- [PluginView.tsx:PluginView] — default export; props `plugin`, `page`.
- [PluginView.tsx:readAppTheme] — `() => themePayload(loadTheme())`.

### settings

- [Settings.tsx:Settings] — default export; props `profile`, `onProfile`,
  `onSignOut`, `initialTab?`, `installed?`.
- [Settings.tsx:Dirs] — the model-directory editor.
- [Settings.tsx:ApiKey] — the Civitai / GitHub / HuggingFace key panel.
- [Settings.tsx:Auth] — the profile panel; props `profile`, `onProfile`, `onSignOut`.
- [Settings.tsx:OidcManager] — the OIDC provider table.
- [Settings.tsx:Themes] — the theme picker and colour editor.
- [Settings.tsx:LoginBackgroundField] — the login backdrop uploader.
- [Settings.tsx:System] — the install-mode, OIDC, assistant and MCP panel; prop `isAdmin`.
- [Settings.tsx:ScanLogs] — the scan log block.
- [Settings.tsx:ColorMenu] — the HSV accent picker; props `type`, `current`, `onPick`, `children`.
- [Settings.tsx:Row] — the label/content row; props `label`, `children`.
- [Settings.tsx:isValidCssColor] — `(v: string) => boolean`.
- [Settings.tsx:hsvToRgb] — `(h, s, v) => {r, g, b}`.
- [Settings.tsx:rgbToHex] — `(r, g, b) => string`.

## Invariants

- `selfUpdateProgress` selects the step table by `isLocal`; `active` is the
  index of the last matcher that tests true, and `/swap done/i` forces
  `active = steps.length` ([Core.tsx:selfUpdateProgress]).
- The self-update failure regex list is fixed and explicitly excludes
  `Git pull failed; retrying` via a negative lookahead
  ([Core.tsx:selfUpdateProgress]).
- The docker and local step tables are not interchangeable: the docker
  `Pulling code` matcher is line-anchored while the local variant is unanchored
  ([Core.tsx:SELF_UPDATE_DOCKER_STEPS], [Core.tsx:SELF_UPDATE_LOCAL_STEPS]).
- The plugin-task poll interval is exactly 2000 ms; only tasks whose `state` is
  `running`, `cancelling` or `paused` are kept
  ([Core.tsx:PluginTaskFloat]).
- Action buttons appear only for the actions a plugin declared —
  `task.actions?.includes('pause')` and `task.actions?.includes('stop')` — while
  `Open <plugin>` is always shown ([Core.tsx:PluginTaskFloat]).
- The downloads poll interval is 3000 ms; the panel clears when no active rows
  remain and `queue_length === 0`, which also resets the dismissal
  ([Core.tsx:DownloadFloat]).
- The scan poll interval is exactly 2000 ms; the first active task of type
  `scan` or `identify` is used, the percentage is clamped to 0–100, and the
  server start stamp is set once per scan ([Core.tsx:ScanFloat]).
- The local scan state wins over the server state; dismissal resets only when
  the run key changes, and the progress bar has a 2% floor
  ([Core.tsx:ScanFloat]).
- Cancelling calls `requestScanCancel()` for a local scan and
  `serverScanCancel()` for a server scan ([Core.tsx:ScanFloat]).
- The queue poll interval is 2500 ms and `maxParallel` from `/settings` is
  clamped to 1–8 ([Core.tsx:Queue]).
- Only rows with `status === 'queued'` and both `modelId` and `versionId` are
  re-POSTed to `/downloads`, keyed `${modelId}:${versionId}` and tracked in a
  `revived` ref so no row is retried twice ([Core.tsx:Queue]).
- `controlTask` returns early unless `item.modelId && item.versionId`; both
  pause and start send `force: true` ([Core.tsx:Queue]).
- The queue status derivation order is active → paused → queued, then history,
  with the mapping `completed:done, running:downloading, failed:failed,
  cancelled:cancelled, queued:queued, paused:paused`
  ([Core.tsx:Queue]).
- `BootstrapCard` treats creation as `!existing && (!serverMode ||
  serverBootstrap)`, and the create form validates a non-empty username, a
  password of at least 8 characters and matching confirmation before any
  request ([Core.tsx:BootstrapCard]).
- The provider favicon cascade is ordered `https://<host>/favicon.ico` →
  `/api/application-images/favicon` → `icons.duckduckgo.com/ip3/<host>.ico` →
  null ([Core.tsx:BootstrapCard]).
- The Plugins update button is disabled while `checking || applying ||
  rebuilding || updateUnavailable`, and `updateUnavailable` is
  `updates?.rebuild?.can_rebuild === false` ([Core.tsx:Plugins]).
- The rebuild poll loops at most 180 times with a 2000 ms (local) or 10 000 ms
  (docker) delay and reloads the window on a non-local `swap done`, a version
  change, or a backend outage ([Core.tsx:Plugins]).
- The rebuild log is polled every 750 ms and the `/updates/core` call uses a
  30-minute timeout ([Core.tsx:Plugins]).
- Branch-channel installs are gated on
  `p.repository.includes('#') && coreVersion && !versionAtLeast(coreVersion,
  '2.8.27')`, which shows an "update core to 2.8.27+" note instead of an
  Install button ([Core.tsx:Plugins]).
- The Volumes panel appears only when `updates?.install_mode?.mode === 'docker'`
  ([Core.tsx:Plugins]).
- Installed-but-unlisted plugins are merged into the catalog list, so an
  unreachable hub still lists installed plugins ([Core.tsx:Plugins]).
- The rebuild dialog closes on a backdrop click only when `!running || failed`
  ([Core.tsx:Plugins]).
- `runAction` error messages are truncated to 160 characters plus an ellipsis
  ([Core.tsx:Plugins]).
- An image is treated as NSFW exactly when `img.nsfwLevel > 1`, and the card is
  blurred only when `blurNsfw && img && isNsfwImage(img)` — the tile is still
  rendered ([Explorer.tsx:isNsfwImage], [Explorer.tsx:Explorer]).
- The queue identity key is `civitai-<modelId>-<versionId>` (falling back to
  `civitai-<modelId>` when there is no version) while the owned key is
  `<modelId>-<versionId>`; both are checked before enabling Download
  ([Explorer.tsx:Explorer]).
- Queue items are emitted with `id: civitai-<modelId>-<versionId>` plus
  `modelId`, `versionId`, `baseModel` and the version's `downloadUrl`
  ([Explorer.tsx:Explorer]).
- `loadMore` is a no-op unless `!loadingInitial && !loadingMore && hasMore &&
  !loadMoreError`; it aborts the previous more-request and ignores `AbortError`
  ([Explorer.tsx:loadMore]).
- `hasMore` is true only when the page returned items and either a
  `nextCursor` is set or `currentPage < totalPages`
  ([Explorer.tsx:loadInitial], [Explorer.tsx:loadMore]).
- A `loadMoreError` blocks all further auto-loading until Retry clears it and
  calls `loadMore` ([Explorer.tsx:Explorer]).
- Changing the query triggers `loadInitial`, whose cleanup aborts both the
  initial and the more request; `AbortError` is never surfaced as an error state
  ([Explorer.tsx:Explorer], [Explorer.tsx:loadInitial]).
- The search token applies only when it differs from the last token; the draft
  and query take `searchSpec.q ?? searchText`, the type falls back to `All`, the
  base models are filtered to `BASE_MODELS` members and the sort falls back to
  `Highest Rated` unless it is in `SORTS` ([Explorer.tsx:Explorer]).
- Appended pages de-duplicate by model id ([Explorer.tsx:loadMore]).
- The initial query defaults are `q ''`, type `All`, no base models, sort
  `Highest Rated`, `nsfw false`; `totalItems` stays null unless greater than 0
  ([Explorer.tsx:Explorer]).
- The library renders sections only for configured folder categories — `dir_<Type>`
  and `dir_<Type>__N` keys with a non-empty path, restricted to `MODEL_TYPES` —
  and only falls back to the categories present in the rows when no directory
  keys exist, so there is never more than one section per configured category
  ([Library.tsx:sections]).
- `fetchServerRows` returning `null` means "could not load" and is never treated
  as an empty library; the view reports an error and retries with a backoff of
  `min(10s, 1500*attempt)` ([Library.tsx:fetchServerRows], [Library.tsx:Library]).
- The library row path is a plain list from `apiGet('/library')` with no
  model-file access; a missing architecture is filled from Civitai, not by
  opening the weights client-side ([Library.tsx:fetchServerRows],
  [Library.tsx:remoteBase]).
- The active category is the selected tab only when it is still in `sections`,
  otherwise `sections[0]`, otherwise null ([Library.tsx:Library]).
- At most 240 cards are shown per category; the limit resets to 240 when the
  active category, query or base-model selection changes, and "Show more" adds
  240 ([Library.tsx:Library]).
- The Civitai update lookup POSTs only rows with `modelId > 0` and
  `versionId > 0`, keys the results `modelId-versionId`, and re-polls every 4 s
  while the server reports `pending`, for at most 5 attempts
  ([Library.tsx:Library], [Library.tsx:updateFor]).
- The Civitai base-model backfill targets only rows without a base model, batches
  at most the first 8 model ids, and persists hits via `setScannedBaseModelByFile`
  so a reload needs no API call ([Library.tsx:Library]).
- A `refreshToken` change reloads the server rows, re-reads the localStorage
  scan records and re-resolves the previews in place — no remount, so the
  filters and scroll position survive ([Library.tsx:Library]).
- The scroll replay runs only when `savedScrollY > 0`, re-applies
  `window.scrollTo(0,target)` at 80/250/600 ms and stops permanently on wheel,
  pointerdown, touchstart or keydown ([Library.tsx:savedScrollY],
  [Library.tsx:Library]).
- The Home rails are three fixed Civitai sorts over one shared query:
  `Highest Rated` → hero = `items[0]`, `Most Downloaded` → featured =
  `slice(0,6)` and total = `totalItems`, `Most Liked` → trending = `slice(0,8)`
  ([Home.tsx:load]).
- The Home queue and owned keys match the Explorer keys, and the hero button is
  disabled when either matches ([Home.tsx:Home]).
- The trending strip renders at most two images per model and only when
  `rail.trending` is non-empty ([Home.tsx:Home]).
- The copied state resets after 1500 ms ([Home.tsx:Home]).
- The plugin page falls back to `page ?? nav_items[0]?.page ?? entry_page ?? ''`;
  when that is empty the view renders a "No page configured" panel and no iframe
  ([PluginView.tsx:PluginView]).
- The iframe `src` is always `/api/plugins/${plugin.id}/page/${current}` and the
  iframe is keyed `${plugin.id}/${current}`, forcing a fresh document per plugin
  and page ([PluginView.tsx:PluginView]).
- Theme messages are sent only to `window.location.origin`, and the `message`
  handler ignores anything whose `e.origin` differs or whose type is not
  `sdcodex:theme-ready` ([PluginView.tsx:PluginView]).
- The theme post fires on mount, on iframe load, on `THEME_CHANGED_EVENT` and
  on a theme-ready request ([PluginView.tsx:PluginView]).
- `isValidCssColor` returns `false` for an empty or whitespace value and
  otherwise accepts the value only when assigning it to a throwaway
  `new Option().style.color` yields a non-empty normalized colour
  ([Settings.tsx:isValidCssColor]).
- `ColorMenu` calls `onPick` only when `isValidCssColor` passes; a wheel click
  outside the radius is ignored, the hue comes from `atan2`, the saturation is
  clamped to at least 0 and the value is clamped to 30–100
  ([Settings.tsx:ColorMenu]).
- `hsvToRgb` rounds all three channels to integers and `rgbToHex` pads every
  channel to two hex digits ([Settings.tsx:hsvToRgb], [Settings.tsx:rgbToHex]).
- The directory keys follow `dir_<Type>` (the primary, never removed by save)
  plus `dir_<Type>__N` extra slots discovered via
  `startsWith('dir_' + t + '__')` and sorted, so a category may hold multiple
  paths ([Settings.tsx:Dirs]).
- `saveType` merges the drafts into the stored map, prunes empty extra slots
  instead of storing blanks, writes `sdcodex.dirs.v1`, and clears the "saved"
  badge after 1500 ms ([Settings.tsx:Dirs]).
- `refreshDirs` merges saved rows into the drafts without clobbering unsaved
  edits and never deletes draft-only rows ([Settings.tsx:Dirs]).
- Scanning is server-first: `serverScan` then `pollServer`; the browser flow is
  only a fallback, and when `showDirectoryPicker` is unsupported a failed server
  call aborts with an explanatory message ([Settings.tsx:Dirs]).
- Scanning never hashes: `scanDir` and `identifyUnknownModels` are separate
  paths, and hashing plus the Civitai lookup happens only in the explicit
  identify step ([Settings.tsx:Dirs]).
- Browser scan flows bracket their work with `beginScan` and always
  `finishScan`, report progress through `updateScan`, and the `scanning` flag
  disables the Scan and Identify buttons ([Settings.tsx:Dirs]).
- `scanAll` skips types with no configured non-empty path, reuses one `seen`
  set across types, and calls `pruneScanned(seen)` once at the end so pruning is
  scoped to the walked folders ([Settings.tsx:Dirs]).
- `pollServer` polls at most 12 times with a 2500 ms delay and stops early when
  `current_task` is null and `queue_length` is 0 ([Settings.tsx:Dirs]).
- Saving a Civitai key refuses an empty key and stores it only after
  `fetchMe(key)` succeeds; changing the API host resets the displayed user and
  status ([Settings.tsx:ApiKey]).
- The HuggingFace token block renders only when `installed` contains a plugin
  with id `comfy-caption`, and a saved token is shown only as a
  configured/not-configured state ([Settings.tsx:ApiKey]).
- With a reachable backend the OIDC providers come from the server and
  `serverMode` is true; without one the rows stay local
  ([Settings.tsx:OidcManager]).
- A provider cannot be saved with a blank `name` or `issuerUrl`; Sign in is
  disabled unless the provider is `enabled`, and without `serverMode` Sign in
  reports that the SSO exchange is server-side
  ([Settings.tsx:OidcManager]).
- A password change requires the current password to verify against
  `profile.passwordHash`, the new password to be at least 8 characters, and
  both new entries to match ([Settings.tsx:Auth]).
- The username is read-only, an empty trimmed display name falls back to
  `profile.username`, and a non-image avatar file is refused
  ([Settings.tsx:Auth]).
- The login-background slider runs 0–100 with step 1 and is stored as
  `opacity / 100` clamped to [0, 1]; it is persisted only on pointer-up,
  key-up or blur ([Settings.tsx:LoginBackgroundField]).
- Replacing the login-background image preserves the previously chosen opacity,
  otherwise the default is used ([Settings.tsx:LoginBackgroundField]).
- The theme editor iterates exactly `THEME_VAR_KEYS` and converts between
  `<input type=color>` and stored space-separated RGB triplets; triplets are
  clamped to 0–255, `rgbTripletToHex` falls back to `#000000` and
  `hexToRgbTriplet` to `0 0 0` ([Settings.tsx:Themes]).
- Saving a theme requires a non-empty trimmed name, rejects a custom slug
  already in the library unless it equals the current slug, inherits `mode` and
  the fonts from the active theme, and switches to `DEFAULT_THEME_SLUG` after a
  delete; Delete is offered only for custom themes ([Settings.tsx:Themes]).
- The install-mode buttons are disabled unless `isAdmin`, not busy, and the
  current status has loaded; OIDC management renders only for admins, and a
  mismatch between the selected and the `runtime_mode` shows a restart warning
  ([Settings.tsx:System]).
- The Settings tab ids are `dirs`, `plugin:<pluginId>:<index>`, `api`, `auth`,
  `themes`, `plugins`, `system`; `initialTab` is adopted only when it exists in
  `tabs` ([Settings.tsx:Settings]).

## Side Effects

- `PluginTaskFloat` calls `apiGet('/plugin-tasks')` on mount and every 2 s, and
  POSTs `/plugin-tasks/<pluginId>/<action>` for a pause or stop action
  ([Core.tsx:PluginTaskFloat]).
- `DownloadFloat` calls `apiGet('/downloads/status')` on mount and every 3 s
  ([Core.tsx:DownloadFloat]).
- `ScanFloat` calls `apiGet('/downloads/status')` on mount and every 2 s,
  subscribes to the local scan state, and calls `requestScanCancel()` or
  `serverScanCancel()` ([Core.tsx:ScanFloat]).
- `Queue` calls `apiGet('/settings')`, `apiGet('/downloads/status')` and then
  polls every 2500 ms; it POSTs `/settings`, `/downloads/pause-all`,
  `/downloads/start-all`, `/downloads/pause`, `/downloads/start`, `/downloads`,
  and `/downloads/cancel` ([Core.tsx:Queue]).
- `BootstrapCard` calls `fetchPublicProviders()` in server mode, POSTs
  `/auth/login` and `/auth/bootstrap`, mirrors the credentials with `mirrorAuth`,
  and assigns `window.location.href` to the server login URL for SSO
  ([Core.tsx:BootstrapCard]).
- `BootstrapCard` reads and writes the theme through `loadTheme()` and
  `saveTheme()` ([Core.tsx:BootstrapCard]).
- `Plugins` calls `apiGet('/updates/check')`, `apiGet('/health')`,
  `apiGet('/plugins')`, `apiGet('/system/rebuild/log')` and
  `apiGet('/plugins/<id>/volumes')`; it POSTs `/updates/core`,
  `/system/rebuild`, `/plugins/<id>/volumes` and `/plugins/install`, and DELETEs
  `/plugins/<id>` ([Core.tsx:Plugins]).
- `Plugins` polls the rebuild log every 750 ms and waits through a 180-iteration
  loop, and issues a raw `fetch('/api/health', {cache:'no-store'})` inside that
  loop after `resetBackendProbe()` ([Core.tsx:Plugins]).
- `Plugins` reloads the window on a detected update completion, registers
  `sdcodex:install-mode-changed` and `focus` listeners, and dispatches
  `sdcodex:plugins-changed` after a successful install or uninstall
  ([Core.tsx:Plugins]).
- `Plugins` scrolls the rebuild log into view with
  `scrollIntoView({block:'end'})` ([Core.tsx:Plugins]).
- The Explorer calls `fetchModels` for the initial page and each subsequent
  page with `AbortController` signals, and calls `probeCivitai` on mount
  ([Explorer.tsx:loadInitial], [Explorer.tsx:loadMore], [Explorer.tsx:Explorer]).
- The Explorer registers an `IntersectionObserver` with a `600px 0px` root margin
  and a passive window `scroll` listener that both trigger `loadMore`
  ([Explorer.tsx:Explorer]).
- The Explorer reads the per-category accent colors via `getDirColors()` on
  mount ([Explorer.tsx:Explorer]).
- `fetchServerRows` calls `apiGet('/library')` through a dynamic import of
  `lib/backend`, gated by `backendAvailable()` ([Library.tsx:fetchServerRows]).
- The library loads previews through `/api/files?path=...` and falls back to
  `/model-placeholder.svg` ([Library.tsx:fileUrl], [Library.tsx:Library]).
- The library POSTs `/library/updates` on every change of the scanned records or
  the server rows, with 4 s retry timers while pending
  ([Library.tsx:Library]).
- The library calls `fetchModel` for up to 8 model ids to backfill a missing
  base model ([Library.tsx:Library]).
- The library reads localStorage through `loadScanned()` on mount, on a
  `refreshToken` change, after the preview resolution and in the backfill
  persistence step ([Library.tsx:Library], [Library.tsx:resolvePreviews]).
- The library resolves local previews through an IndexedDB handle lookup plus
  File System Access reads, and creates object URLs
  ([Library.tsx:resolvePreviews]).
- The library registers a passive window `scroll` listener that writes
  `savedScrollY` through `requestAnimationFrame`, replays the scroll with
  80/250/600 ms timers and cancels on user input
  ([Library.tsx:savedScrollY], [Library.tsx:Library]).
- The library re-fetches its rows on the window `focus` event
  ([Library.tsx:Library]).
- `Home` issues three parallel `fetchModels` requests (Highest Rated, Most
  Downloaded, Most Liked) on mount and reads `loadScanned()` for the local count
  ([Home.tsx:load], [Home.tsx:Home]).
- `Home` writes the trigger text to the clipboard and resets the copied state
  after 1500 ms ([Home.tsx:copyText], [Home.tsx:Home]).
- `PluginView` loads the iframe from `/api/plugins/<plugin-id>/page/<page>`
  ([PluginView.tsx:PluginView]).
- `PluginView` posts `{type:'sdcodex:theme', theme}` into the iframe's
  `contentWindow`, targeting `window.location.origin`
  ([PluginView.tsx:PluginView]).
- `PluginView` registers a window `message` listener and a `THEME_CHANGED_EVENT`
  listener that re-post the palette, and reads the active theme through
  `loadTheme()` ([PluginView.tsx:PluginView], [PluginView.tsx:readAppTheme]).
- The Settings directory panel writes `sdcodex.dirs.v1` and reads and writes the
  settings store ([Settings.tsx:Dirs]).
- The Settings directory panel looks up IndexedDB handles with
  `getHandle('dir_' + t)` and picks directories via `bindDirectoryKey(key)`
  ([Settings.tsx:Dirs]).
- The Settings directory panel calls `serverScan`, `serverScanStatus`, the
  browser fallbacks `scanDir` and `identifyUnknownModels`, and the persistence
  hooks `loadScanned` and `pruneScanned` ([Settings.tsx:Dirs]).
- The Settings directory panel calls `pushSettings()` on every save, colour
  change, toggle or custom-directory change, pushes scan log lines through
  `say`, and broadcasts scan state via `beginScan` / `updateScan` / `finishScan`
  ([Settings.tsx:Dirs]).
- The Settings directory panel sets a 1500 ms timer for the "saved" badge and a
  2500 ms timer per `pollServer` iteration, and listens for
  `SETTINGS_CHANGED_EVENT` ([Settings.tsx:Dirs]).
- The API key panel validates with `fetchMe(key)`, calls
  `/comfy-caption/models/token-status` and POSTs `/comfy-caption/models/token`,
  and uses `/plugins/github-token` via `apiGet` / `apiPost` after
  `backendAvailable()` ([Settings.tsx:ApiKey]).
- The API key panel listens for `sdcodex:api-key-changed` and
  `sdcodex:api-user-changed` and writes the key, mirror and user through the
  settings store ([Settings.tsx:ApiKey]).
- The OIDC manager calls `fetchServerProviders`, `createServerProvider`,
  `deleteServerProvider`, `testServerProvider` and `serverLoginUrl`, redirects
  with `window.location.href = await serverLoginUrl(p.id)`, and falls back to
  the local `saveProvider` / `deleteProvider` / `testDiscovery`
  ([Settings.tsx:OidcManager]).
- The profile panel calls `saveProfile` and `pushProfile(next)` on every persist,
  `endSession()` on sign out, `verifyPassword` / `hashPassword` for a password
  change, and uses `URL.createObjectURL` / `URL.revokeObjectURL` for the avatar
  crop ([Settings.tsx:Auth]).
- The login-background field calls `prepareLoginBackground(file)`,
  `saveLoginBackground` / `clearLoginBackground`, `loadLoginBackground`,
  `loginBackgroundOpacity` and `loginBackgroundBytes`, and listens for
  `LOGIN_BG_EVENT` and `storage` ([Settings.tsx:LoginBackgroundField]).
- The theme panel calls `saveTheme`, `saveCustomTheme`, `deleteCustomTheme`,
  `allThemes` and `findTheme`, and PUTs `/profile` with the theme on every
  apply, save or delete ([Settings.tsx:Themes]).
- The System panel GETs `/system/install-mode` on mount, PUTs
  `/system/install-mode` on save, and dispatches `sdcodex:install-mode-changed`
  ([Settings.tsx:System]).
- The scan log block subscribes to the scan log store and calls `clearScanLog()`
  on Clear ([Settings.tsx:ScanLogs]).
- The Settings view loads a plugin settings page in an iframe from
  `/api/plugins/<id>/settings/<page>` ([Settings.tsx:Settings]).

## Verification

- Run: `npm run build` (from `app/`; this package has no test script —
  `npm run lint` is the lint target).
