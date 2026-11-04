# SDCodex Browser Services (lib)

## Overview

`lib/` is the browser-side service layer of the SDCodex frontend. It contains
two kinds of module: the API clients that talk to the Flask backend through the
same-origin `/api` prefix, and the browser-local stores (localStorage, IndexedDB,
in-memory pub/sub) that keep the UI usable when the backend is unreachable.
It also holds the scan engine, which is the only place in the frontend that
touches the File System Access API and the user's model directories.

Modules: `backend.ts`, `auth.ts`, `settings.ts`, `themes.ts`, `civitai.ts`,
`categories.ts`, `plugins.ts`, `assistant.ts`, `loginBackground.ts`, `scan.ts`,
`idb.ts`, `library.ts`, `queue.ts`, `scanstate.ts`, `scanlog.ts`.

## Interface

### backend client

- [backend.ts:backendAvailable] — `() => Promise<boolean>`; cached reachability probe.
- [backend.ts:resetBackendProbe] — `() => void`.
- [backend.ts:apiGet] — `<T>(path: string) => Promise<T>`; `GET /api{path}`.
- [backend.ts:apiPost] — `<T>(path: string, body: unknown, timeoutMs?) => Promise<T>`.
- [backend.ts:apiPut] — `<T>(path: string, body: unknown) => Promise<T>`.
- [backend.ts:apiDelete] — `<T>(path: string) => Promise<T>`.
- [backend.ts:mirrorAuth] — `(kind: 'bootstrap' | 'login', creds) => Promise<void>`.
- [backend.ts:backendLogout] — `() => Promise<void>`.

### auth

- [auth.ts:Profile] — interface with `username`, `displayName`, `email`,
  `isAdmin`, `authProvider`, `passwordHash`, `avatar`, `theme?`, `createdAt`.
- [auth.ts:OidcProvider] — interface with `id`, `name`, `enabled`, `issuerUrl`,
  `clientId`, `clientSecret`, `redirectUri`, `scopes`, `usernameClaim`,
  `emailClaim`, `displayNameClaim`, `adminClaim`, `adminValue`.
- [auth.ts:loadProfile], [auth.ts:saveProfile], [auth.ts:clearProfile],
  [auth.ts:processAvatar], [auth.ts:bootstrapUser], [auth.ts:hashPassword],
  [auth.ts:verifyPassword], [auth.ts:hasSession].
- [auth.ts:ServerAuthState] — interface `{authed, bootstrap, user}`.
- [auth.ts:fetchServerAuth], [auth.ts:adoptServerUser].
- [auth.ts:ServerProfile] — `ServerAuthState['user']` plus optional `avatarData`.
- [auth.ts:pullServerProfile], [auth.ts:pushProfile].
- [auth.ts:getLastServerAvatar], [auth.ts:setLastServerAvatar].
- [auth.ts:startSession], [auth.ts:endSession], [auth.ts:wipeAccount],
  [auth.ts:initials].
- [auth.ts:loadProviders], [auth.ts:blankProvider], [auth.ts:saveProvider],
  [auth.ts:deleteProvider], [auth.ts:testDiscovery].
- [auth.ts:PublicProvider] — interface `{id: number, name, host}`.
- [auth.ts:fetchPublicProviders], [auth.ts:fetchServerProviders],
  [auth.ts:createServerProvider], [auth.ts:deleteServerProvider],
  [auth.ts:testServerProvider], [auth.ts:serverLoginUrl],
  [auth.ts:completeOidcCallback].

### settings

- [settings.ts:MODEL_TYPES] — the folder-category tuple.
- [settings.ts:API_MIRRORS] — `['civitai.com', 'civitai.red']`.
- [settings.ts:getApiKey], [settings.ts:setApiKey], [settings.ts:clearApiKey],
  [settings.ts:getApiUser], [settings.ts:setApiUser], [settings.ts:getApiMirror],
  [settings.ts:setApiMirror].
- [settings.ts:getOrganizeByBase], [settings.ts:setOrganizeByBase],
  [settings.ts:getStabilityMatrix], [settings.ts:setStabilityMatrix].
- [settings.ts:SETTINGS_CHANGED_EVENT] — `'sdcodex:settings-changed'`.
- [settings.ts:getDirectories], [settings.ts:setDirectory],
  [settings.ts:getCustomDirs], [settings.ts:setCustomDir],
  [settings.ts:deleteCustomDir].
- [settings.ts:getDirPaths], [settings.ts:addDirPath], [settings.ts:removeDirPath].
- [settings.ts:getDirColors], [settings.ts:setDirColor],
  [settings.ts:targetDirFor].
- [settings.ts:pullSettings], [settings.ts:pushSettings].

### themes

- [themes.ts:ThemeDef] — interface `{name, slug, mode, blurb, vars, fontDisplay, fontBody}`.
- [themes.ts:THEMES] — the eight built-in themes.
- [themes.ts:THEME_STORAGE_KEY], [themes.ts:THEME_CHANGED_EVENT],
  [themes.ts:THEME_LIBRARY_EVENT], [themes.ts:DEFAULT_THEME_SLUG].
- [themes.ts:THEME_VAR_KEYS] — the twelve `--c-*` token keys.
- [themes.ts:THEME_VAR_LABELS].
- [themes.ts:customThemeSlug], [themes.ts:isCustomTheme],
  [themes.ts:loadCustomThemes], [themes.ts:saveCustomTheme],
  [themes.ts:deleteCustomTheme], [themes.ts:allThemes], [themes.ts:findTheme],
  [themes.ts:customThemeCss], [themes.ts:isThemeSlug].
- [themes.ts:loadTheme], [themes.ts:THEME_PAYLOAD_KEY], [themes.ts:themePayload],
  [themes.ts:saveThemePayload], [themes.ts:saveTheme], [themes.ts:themeClass].

### civitai

- [civitai.ts:CivitaiImageMeta], [civitai.ts:CivitaiImage],
  [civitai.ts:CivitaiFile], [civitai.ts:CivitaiVersion], [civitai.ts:CivitaiModel],
  [civitai.ts:CivitaiPage].
- [civitai.ts:MODEL_TYPES], [civitai.ts:BASE_MODELS], [civitai.ts:SORTS].
- [civitai.ts:ExplorerQuery].
- [civitai.ts:probeCivitai], [civitai.ts:fetchModels], [civitai.ts:CivitaiMe],
  [civitai.ts:fetchMe], [civitai.ts:fetchModel], [civitai.ts:fetchVersionByHash].
- [civitai.ts:formatCount], [civitai.ts:targetDir].

### categories, plugins, assistant, login background

- [categories.ts:folderForModelType], [categories.ts:accentColor].
- [plugins.ts:HUB_URL], [plugins.ts:HubPlugin], [plugins.ts:HubCore],
  [plugins.ts:HubCatalog], [plugins.ts:fetchCatalog], [plugins.ts:versionAtLeast].
- [plugins.ts:PluginNavItem], [plugins.ts:PluginSettingTab],
  [plugins.ts:InstalledPlugin], [plugins.ts:InstalledPluginsResult],
  [plugins.ts:fetchInstalled].
- [assistant.ts:AssistantStatus], [assistant.ts:AssistantSearchParams],
  [assistant.ts:AssistantAction], [assistant.ts:AssistantPending],
  [assistant.ts:AssistantMessage], [assistant.ts:AssistantReply],
  [assistant.ts:McpSettings], [assistant.ts:AssistantTestResult].
- [assistant.ts:getAssistantStatus], [assistant.ts:assistantChat],
  [assistant.ts:saveAssistantSettings], [assistant.ts:testAssistant],
  [assistant.ts:getMcpSettings], [assistant.ts:saveMcpSettings].
- [loginBackground.ts:LOGIN_BG_EVENT], [loginBackground.ts:LoginBackground],
  [loginBackground.ts:DEFAULT_LOGIN_BG_OPACITY], [loginBackground.ts:loginBackgroundOpacity],
  [loginBackground.ts:loadLoginBackground], [loginBackground.ts:saveLoginBackground],
  [loginBackground.ts:clearLoginBackground], [loginBackground.ts:loginBackgroundBytes],
  [loginBackground.ts:prepareLoginBackground].

### scan engine and stores

- [scan.ts:serverScan], [scan.ts:serverScanCancel], [scan.ts:ServerScanStatus],
  [scan.ts:serverScanStatus].
- [scan.ts:MODEL_EXTS], [scan.ts:sha256Hex], [scan.ts:pickDirectory],
  [scan.ts:pathId], [scan.ts:baseModelFromMetadata], [scan.ts:inferBaseModel].
- [scan.ts:ScanHandle], [scan.ts:ScanRoot], [scan.ts:boundFolders].
- [scan.ts:SidecarIdentity], [scan.ts:identityFromSidecar],
  [scan.ts:baseModelFromPath], [scan.ts:resolveRecordBaseModel].
- [scan.ts:scanDir], [scan.ts:identifyUnknownModels], [scan.ts:renameScannedFiles].
- [scan.ts:ScannedMatch], [scan.ts:identifyScannedRecord].
- [scan.ts:resolveBound], [scan.ts:bindDirectory], [scan.ts:bindDirectoryKey].
- [idb.ts:putHandle], [idb.ts:getHandle], [idb.ts:forgetHandle],
  [idb.ts:ensurePermission].
- [library.ts:ScannedModel], [library.ts:loadScanned], [library.ts:upsertScanned],
  [library.ts:renameScannedFileRecord], [library.ts:setScannedBaseModel],
  [library.ts:setScannedBaseModelByFile], [library.ts:setScannedImageName],
  [library.ts:adoptScannedMatch], [library.ts:pruneScanned],
  [library.ts:deleteScanned].
- [queue.ts:QueueItem], [queue.ts:loadQueue], [queue.ts:addToQueue],
  [queue.ts:removeFromQueue], [queue.ts:clearQueue], [queue.ts:clearCompleted],
  [queue.ts:isPaused], [queue.ts:setPaused].
- [scanstate.ts:LocalScanState], [scanstate.ts:getScanState],
  [scanstate.ts:beginScan], [scanstate.ts:updateScan],
  [scanstate.ts:requestScanCancel], [scanstate.ts:isScanCancelled],
  [scanstate.ts:finishScan], [scanstate.ts:subscribeScanState].
- [scanlog.ts:getScanLog], [scanlog.ts:pushScanLog], [scanlog.ts:clearScanLog],
  [scanlog.ts:subscribeScanLog].

## Invariants

- `PBKDF2_ITER` is fixed at 210 000 and the stored hash format is exactly
  `pbkdf2$<iter>$<salt-b64>$<hash-b64>` ([auth.ts:PBKDF2_ITER],
  [auth.ts:hashPassword]).
- `verifyPassword` re-derives using the iteration count parsed from the stored
  string, so old hashes stay valid; any failure returns `false` rather than
  throwing ([auth.ts:verifyPassword]).
- `processAvatar` always produces a square 128px JPEG at quality 0.85
  ([auth.ts:processAvatar]).
- The session flag is only the presence of the session key; real enforcement is
  the backend httpOnly cookie ([auth.ts:hasSession]).
- Admin rights are granted exactly when `sdcodex.bootstrapped.v1 !== '1'` at
  call time; the flag is written immediately afterwards and a storage failure
  defaults to first-user ([auth.ts:bootstrapUser]).
- `adoptServerUser` never clobbers local-only state: the password hash and
  avatar carry over only when the username matches, and empty server fields fall
  back to the existing values ([auth.ts:adoptServerUser]).
- The avatar merge in `pullServerProfile` is divergence-safe: the server copy is
  adopted only when it differs from the last-seen server copy; an unchanged
  server copy keeps a local unpushed avatar and re-pushes it
  ([auth.ts:pullServerProfile]).
- `pushProfile` returns `false` instead of throwing, so a failed push never
  silently loses an avatar ([auth.ts:pushProfile]).
- `loadProviders` returns `[]` for missing, unparsable or non-array data and
  never throws ([auth.ts:loadProviders]).
- `blankProvider` defaults the redirect URI to
  `${window.location.origin}/auth/oidc/callback`, the scopes to
  `openid profile email`, and the claims to `preferred_username` / `email` /
  `name` ([auth.ts:blankProvider]).
- `fetchServerProviders` never carries the client secret back — `clientSecret`
  is always `''` ([auth.ts:fetchServerProviders]).
- A negative backend probe is trusted for only 2 000 ms
  ([backend.ts:NEGATIVE_TTL_MS]); a positive result is trusted until
  `resetBackendProbe` is called ([backend.ts:backendAvailable]).
- The default request ceiling is 300 000 ms; `apiPost` accepts an override and
  `apiDelete` uses the same ceiling ([backend.ts:REQUEST_TIMEOUT_MS]).
- `call` refuses to fetch when `backendAvailable()` is false (throwing
  `backend unreachable`) and always sends `credentials: 'include'` with a JSON
  content type ([backend.ts:call]).
- `apiPost` and `apiPut` prefer the server's JSON `error`/`message` text over
  `backend <status>`; `apiGet` and `apiDelete` throw the bare `backend <status>`
  ([backend.ts:apiPost], [backend.ts:apiPut], [backend.ts:apiGet],
  [backend.ts:apiDelete]).
- `mirrorAuth` accepts only the kinds `bootstrap` and `login`
  ([backend.ts:mirrorAuth]).
- Directory keys are exactly `dir_<modelType>`, with extra slots read as
  `dir_<modelType>__N` sorted lexicographically; `addDirPath` uses the first
  free integer index starting at 1 ([settings.ts:setDirectory],
  [settings.ts:getDirPaths], [settings.ts:addDirPath]).
- The API mirror host is coerced to anything other than `civitai.red` into
  `civitai.com` ([settings.ts:getApiMirror], [settings.ts:setApiMirror]).
- The `organizeByBase` and `stabilitymatrix` flags treat only the literal `'1'`
  as on; the setters always write `'1'` or `'0'`
  ([settings.ts:getOrganizeByBase], [settings.ts:getStabilityMatrix]).
- `pullSettings` must not overwrite `organizeByBase` / `stabilitymatrix` while a
  local edit is pending, and `pushSettings` clears the pending set only after a
  successful POST ([settings.ts:pending], [settings.ts:pushSettings]).
- `pullSettings` preserves the existing local API key when the server row
  returns an empty `civitaiApiKey` ([settings.ts:pullSettings]).
- `targetDirFor` falls back to `/models/<modelType lowercased>/<baseModel slug>/`
  where the slug is lowercased with non-alphanumerics replaced by `_`
  ([settings.ts:targetDirFor]).
- `SETTINGS_CHANGED_EVENT` is dispatched whenever a settable value changes
  ([settings.ts:SETTINGS_CHANGED_EVENT]).
- The palette is fixed to exactly twelve tokens — `--c-bg`, `--c-bg-lowest`,
  `--c-bg-low`, `--c-obsidian`, `--c-bg-high`, `--c-bg-highest`, `--c-ink`,
  `--c-ink-muted`, `--c-ink-faint`, `--c-primary`, `--c-secondary`,
  `--c-tertiary` — and the `V()` helper emits exactly those keys
  ([themes.ts:THEME_VAR_KEYS]).
- The active theme can never be empty: `loadTheme`, `saveTheme`, `themeClass`
  and `themePayload` all fall back to `obsidian-codex` (or `THEMES[0]`)
  ([themes.ts:DEFAULT_THEME_SLUG]).
- The class naming scheme is exactly `theme-<slug>`, and `customThemeCss` emits
  matching `.theme-<slug>` rules so custom and built-in themes share one
  switching mechanism ([themes.ts:themeClass], [themes.ts:customThemeCss]).
- Custom slugs are `custom-` plus the lowercased name with non-alphanumerics
  collapsed to `-`, trimmed and capped at 48 characters
  ([themes.ts:customThemeSlug]).
- `loadCustomThemes` accepts only entries whose slug matches
  `/^custom-[a-z0-9-]+$/` with a string name, a `dark`/`light` mode and an
  object `vars` ([themes.ts:loadCustomThemes]).
- `saveCustomTheme` replaces an entry with the same slug in place, so the list
  keeps no duplicate slugs ([themes.ts:saveCustomTheme]).
- A missing token in a saved theme is emitted as `0 0 0` rather than omitted
  ([themes.ts:customThemeCss]).
- `fetchModels` hard-codes `limit` to `'24'`; a `cursor` is sent whenever the
  query carries a non-empty one, and `page` is sent only when there is no cursor
  and the trimmed search term is empty; `types` is appended only when the type
  is not `All` ([civitai.ts:fetchModels]).
- `nextCursor` is `metadata.nextCursor` when present, otherwise the `cursor`
  parameter parsed out of `metadata.nextPage`; `totalPages` falls back to 9999
  when a cursor exists, otherwise 1 ([civitai.ts:fetchModels]).
- Any non-ok Civitai response throws `Civitai API <status>`
  ([civitai.ts:fetchModels]).
- `probeCivitai` treats any status below 500 as reachable, so a 401 still
  counts as alive ([civitai.ts:probeCivitai]).
- `fetchMe` maps both 401 and 403 to `Key rejected (unauthorized)`
  ([civitai.ts:fetchMe]).
- Dev builds select `/civitai-red/api/v1(/models)` when the mirror key holds
  `civitai.red`, otherwise `/civitai/api/v1(/models)`; production always uses
  the same-origin relay `/api/civitai(/models)`
  ([civitai.ts:apiBase], [civitai.ts:apiRoot]).
- The Authorization header is emitted only when a key is present, and the
  mirror defaults to `civitai.com` when localStorage access fails
  ([civitai.ts:mirrorHost], [civitai.ts:authHeaders]).
- `targetDir` maps Checkpoint → `checkpoints`, LORA/LoCon → `lora`, VAE → `vae`,
  Controlnet → `controlnet` and everything else → `misc`
  ([civitai.ts:targetDir]).
- `folderForModelType` passes folder categories through unchanged before the
  API→folder lookup, which finally falls back to `Other`
  ([categories.ts:folderForModelType]).
- `accentColor` returns `colors[modelType]` first and falls back to
  `colors[folderForModelType(modelType)]` ([categories.ts:accentColor]).
- `versionAtLeast` parses dotted segments with `parseInt` (NaN → 0), compares
  them pairwise over the longer length with missing segments as 0, and returns
  `true` for equal versions ([plugins.ts:versionAtLeast]).
- `fetchCatalog` returns `live: false` with an empty fallback catalog when the
  backend is unreachable or `plugins` is not an array; `refresh` appends
  `?refresh=1` ([plugins.ts:fetchCatalog]).
- `fetchInstalled` returns `{list: null, checked: false}` when the backend is
  unavailable or the request throws, so callers keep their previous list
  ([plugins.ts:fetchInstalled]).
- `assistantChat` includes `approved` only when an approved
  `{name, args}` is supplied ([assistant.ts:assistantChat]).
- `loginBackgroundOpacity` returns the default opacity for a non-finite value
  and otherwise clamps to 0–1 ([loginBackground.ts:loginBackgroundOpacity]).
- `loadLoginBackground` returns `null` when nothing is stored, the JSON fails to
  parse, or the `dataUrl` is not a string starting with `data:image/`
  ([loginBackground.ts:loadLoginBackground]).
- `saveLoginBackground` clamps the opacity to 0–1 before storing and rethrows a
  storage failure as `That image is too large to store in this browser. Try a
  smaller file.` ([loginBackground.ts:saveLoginBackground]).
- `prepareLoginBackground` rejects non-image MIME types and files over 30 MB,
  scales so the longest edges never exceed 1920×1080 with a minimum of 1px, and
  always emits the default opacity
  ([loginBackground.ts:prepareLoginBackground]).
- The scan is two-pass and never hashes during a scan: pass 1 reads sidecars
  only and pass 2 lists the remaining files with an empty hash and
  `identified: false` ([scan.ts:scanDir]).
- Only files whose lowercase name ends with a `MODEL_EXTS` entry are collected
  while walking, and subdirectories are recursed with keys relative to the
  linked folder ([scan.ts:scanDir], [scan.ts:MODEL_EXTS]).
- Pruning is scoped to the folders actually walked, keyed
  `${f.dirKey}/${f.rel}` ([scan.ts:scanDir]).
- Unidentified records use `modelId: 0` and a stable stand-in `versionId` of
  `pathId(`${f.dirKey}/${f.rel}`)` ([scan.ts:scanDir], [scan.ts:pathId]).
- `identityFromSidecar` requires both `modelId` and `versionId` to be finite and
  greater than zero, otherwise it returns `null` and the file falls through to
  unidentified; hashes are lowercased and truncated to 12 hex characters
  ([scan.ts:identityFromSidecar]).
- `inferBaseModel` returns `''` for non-`.safetensors` files and when the header
  length is zero or above 4 MiB, so the whole file is never read
  ([scan.ts:inferBaseModel]).
- `identifyUnknownModels` processes only records with `identified === false` and
  skips a record when no root is bound or the read permission is not granted
  ([scan.ts:identifyUnknownModels]).
- `resolveRecordBaseModel` tries the record's own directory roots first, prefers
  the sidecar base model over the weights header, and finally falls back to
  `baseModelFromPath` ([scan.ts:resolveRecordBaseModel]).
- `renameScannedFiles` rejects names containing `\`, `/` or NUL, refuses when the
  target model file or a target sidecar/preview already exists, and returns
  early when the base name is unchanged ([scan.ts:renameScannedFiles]).
- `bindDirectoryKey` returns `null` on `AbortError` (a cancelled picker) but
  rethrows other errors, and returns `null` when readwrite permission is
  refused ([scan.ts:bindDirectoryKey]).
- `serverScan` throws `backend unreachable` when the backend is unavailable, and
  omits `mode` from the payload unless it is not `scan` ([scan.ts:serverScan]).
- The IndexedDB database is `sdcodex-fs` with a single `handles` object store at
  version 1 ([idb.ts:open]).
- `ensurePermission` returns `true` when neither `queryPermission` nor
  `requestPermission` exists and `false` on any thrown error
  ([idb.ts:ensurePermission]).
- `upsertScanned` replaces records matching the same `(modelId, versionId)` and
  records matching the same `(dirKey, filename)`, so a rescan cannot leave a
  duplicate card ([library.ts:upsertScanned]).
- On a localStorage quota failure the library retries with only the last 200
  records and then swallows the error ([library.ts:persist]).
- `pruneScanned` keeps only records whose key `${dirKey}/${filename}` is in the
  keep set and returns the removed count ([library.ts:pruneScanned]).
- `setScannedBaseModel` and `setScannedBaseModelByFile` refuse to overwrite an
  existing non-empty base model ([library.ts:setScannedBaseModel],
  [library.ts:setScannedBaseModelByFile]).
- `renameScannedFileRecord` rewrites the image name only when it starts with the
  old base name, and is a no-op when the record is absent
  ([library.ts:renameScannedFileRecord]).
- `adoptScannedMatch` sets `identified: true` and a fresh `scannedAt`, removing
  the old record before appending the patched one
  ([library.ts:adoptScannedMatch]).
- `addToQueue` returns the existing list unchanged when an item with the same
  id is already queued, and stamps `addedAt` plus `status: 'queued'`
  ([queue.ts:addToQueue]).
- `clearCompleted` removes only items whose status is `done`
  ([queue.ts:clearCompleted]).
- The paused flag is the string `'1'` under `sdcodex.queue.paused.v1`, and a
  read failure defaults to `false` ([queue.ts:isPaused]).
- `beginScan` resets `cancelRequested` at the start of every run
  ([scanstate.ts:beginScan]).
- `isScanCancelled` gates the browser loops — `scanDir` and
  `identifyUnknownModels` check it on each iteration
  ([scanstate.ts:isScanCancelled], [scan.ts:scanDir],
  [scan.ts:identifyUnknownModels]).
- `updateScan` is a no-op when no state is active ([scanstate.ts:updateScan]).
- `finishScan` sets `current = total`, emits, and clears the state after 4000 ms
  only when the state object is still the same instance
  ([scanstate.ts:finishScan]).
- The scan log keeps at most 100 lines ([scanlog.ts:pushScanLog]).

## Side Effects

- `loadProfile`, `saveProfile` and `clearProfile` read, write and remove
  `sdcodex.profile.v1` in localStorage ([auth.ts:loadProfile],
  [auth.ts:saveProfile], [auth.ts:clearProfile]).
- `bootstrapUser` reads and writes `sdcodex.bootstrapped.v1`, then calls
  `saveProfile` and `startSession` ([auth.ts:bootstrapUser]).
- `hashPassword` and `verifyPassword` use `crypto.getRandomValues` for the salt
  and `crypto.subtle.deriveBits` for PBKDF2 ([auth.ts:hashPassword],
  [auth.ts:verifyPassword]).
- `processAvatar` creates an image and a canvas, uses
  `URL.createObjectURL` / `URL.revokeObjectURL`, and calls
  `toDataURL('image/jpeg', 0.85)` ([auth.ts:processAvatar]).
- `startSession` writes a random 32-byte token to the session key, and
  `endSession` removes it ([auth.ts:startSession], [auth.ts:endSession]).
- The last-seen server avatar is persisted under `sdcodex.avatar.server.v1`
  ([auth.ts:getLastServerAvatar], [auth.ts:setLastServerAvatar]).
- OIDC provider rows are persisted under `sdcodex.oidc.v1`
  ([auth.ts:loadProviders], [auth.ts:persistProviders]).
- `fetchServerAuth` GETs `/auth/status`, `pullServerProfile` GETs `/profile`,
  `pushProfile` PUTs `/profile`, `fetchPublicProviders` GETs `/oidc/public`,
  `fetchServerProviders` GETs `/oidc`, `createServerProvider` POSTs `/oidc`,
  `deleteServerProvider` DELETEs `/oidc/<id>`, `testServerProvider` POSTs
  `/oidc/<id>/test`, `serverLoginUrl` GETs `/oidc/<id>/login-url` and
  `completeOidcCallback` POSTs `/auth/oidc/callback`
  ([auth.ts:fetchServerAuth], [auth.ts:pullServerProfile], [auth.ts:pushProfile],
  [auth.ts:fetchPublicProviders], [auth.ts:fetchServerProviders],
  [auth.ts:createServerProvider], [auth.ts:deleteServerProvider],
  [auth.ts:testServerProvider], [auth.ts:serverLoginUrl],
  [auth.ts:completeOidcCallback]).
- `testDiscovery` fetches the external
  `${issuer}/.well-known/openid-configuration` ([auth.ts:testDiscovery]).
- `backendAvailable` fetches `/api/health` with an `AbortController` timer and
  mutates the module-level reachability cache
  ([backend.ts:backendAvailable], [backend.ts:resetBackendProbe]).
- `call` fetches `/api${path}` with `credentials: 'include'`, and `apiDelete`
  fetches `/api${path}` with method `DELETE` ([backend.ts:call],
  [backend.ts:apiDelete]).
- `mirrorAuth` POSTs `/auth/bootstrap` or `/auth/login`; `backendLogout` POSTs
  `/auth/logout` ([backend.ts:mirrorAuth], [backend.ts:backendLogout]).
- The settings store reads and writes `sdcodex.apiKey.v1`,
  `sdcodex.apiUser.v1`, `sdcodex.apiMirror.v1`, `sdcodex.dirs.v1`,
  `sdcodex.customDirs.v1` and `sdcodex.dirColors.v1`
  ([settings.ts:read], [settings.ts:write]).
- `setApiKey` and `clearApiKey` dispatch `sdcodex:api-key-changed`;
  `setApiUser` dispatches `sdcodex:api-user-changed`
  ([settings.ts:setApiKey], [settings.ts:clearApiKey], [settings.ts:setApiUser]).
- `notifySettingsChanged` dispatches `SETTINGS_CHANGED_EVENT`
  ([settings.ts:notifySettingsChanged]).
- `pullSettings` GETs `/settings` and writes the result into localStorage;
  `pushSettings` POSTs `/settings` ([settings.ts:pullSettings],
  [settings.ts:pushSettings]).
- Custom themes are persisted under `sdcodex.theme.custom.v1` and the change
  dispatches `THEME_LIBRARY_EVENT` ([themes.ts:persistCustomThemes]).
- `loadTheme` reads `sdcodex.theme.md.v1`; `saveTheme` writes it and dispatches
  `THEME_CHANGED_EVENT`; `saveThemePayload` writes
  `sdcodex.theme.payload.v1` ([themes.ts:loadTheme], [themes.ts:saveTheme],
  [themes.ts:saveThemePayload]).
- `mirrorHost` reads `sdcodex.apiMirror.v1` and `authHeaders` reads
  `sdcodex.apiKey.v1` ([civitai.ts:mirrorHost], [civitai.ts:authHeaders]).
- `probeCivitai` fetches `${apiRoot()}/models?limit=1`, `fetchModels` fetches
  `${apiBase()}?<params>`, `fetchMe` fetches `${apiRoot()}/me`, `fetchModel`
  fetches `${apiBase()}/${modelId}` and `fetchVersionByHash` fetches
  `${apiBase()}/model-versions/by-hash/${hash}`
  ([civitai.ts:probeCivitai], [civitai.ts:fetchModels], [civitai.ts:fetchMe],
  [civitai.ts:fetchModel], [civitai.ts:fetchVersionByHash]).
- `fetchCatalog` and `fetchInstalled` dynamically import `./backend` and call
  `apiGet('/plugins/store')` and `apiGet('/plugins')`
  ([plugins.ts:fetchCatalog], [plugins.ts:fetchInstalled]).
- The assistant client POSTs and GETs `/assistant/status`, `/assistant/chat`,
  `/assistant/settings`, `/assistant/test` and `/mcp/settings`
  ([assistant.ts:getAssistantStatus], [assistant.ts:assistantChat],
  [assistant.ts:saveAssistantSettings], [assistant.ts:testAssistant],
  [assistant.ts:getMcpSettings], [assistant.ts:saveMcpSettings]).
- The login background reads, writes and removes
  `sdcodex.login.background.v1` and dispatches `LOGIN_BG_EVENT`
  ([loginBackground.ts:loadLoginBackground],
  [loginBackground.ts:saveLoginBackground], [loginBackground.ts:clearLoginBackground]).
- `prepareLoginBackground` decodes the image, creates a canvas, fills it with
  `#0f131c`, draws the image and re-encodes it as JPEG
  ([loginBackground.ts:prepareLoginBackground]).
- `serverScan` POSTs `/api/scan`, `serverScanCancel` POSTs `/api/scan/cancel`
  and `serverScanStatus` GETs `/api/downloads/status`
  ([scan.ts:serverScan], [scan.ts:serverScanCancel], [scan.ts:serverScanStatus]).
- `identifyUnknownModels` and `identifyScannedRecord` hash the file with
  `crypto.subtle` and perform a Civitai by-hash lookup
  ([scan.ts:identifyUnknownModels], [scan.ts:identifyScannedRecord]).
- `sha256Hex` reads `file.arrayBuffer()` and calls
  `crypto.subtle.digest('SHA-256')` ([scan.ts:sha256Hex]).
- `pickDirectory` calls `window.showDirectoryPicker`
  ([scan.ts:pickDirectory]).
- `scanDir` iterates directories via `directory.values()`, resolves
  `getDirectoryHandle` and `getFileHandle().getFile()`, and requests permission
  on each root ([scan.ts:scanDir]).
- `readModelSidecar` reads `<base><suffix>` through the File System Access API
  ([scan.ts:readModelSidecar]).
- `renameScannedFiles` writes through `handle.move()` or
  `createWritable` / `write` / `close`, removes entries with `removeEntry`, and
  calls `renameScannedFileRecord` to update the localStorage record
  ([scan.ts:renameScannedFiles]).
- `identifyUnknownModels` calls `upsertScanned` to persist its results
  ([scan.ts:identifyUnknownModels]).
- `boundFolders` reads `getDirectories()` and looks each key up in IndexedDB;
  `bindDirectoryKey` writes the handle with `putHandle`
  ([scan.ts:boundFolders], [scan.ts:bindDirectoryKey]).
- The IndexedDB helpers open `sdcodex-fs` version 1 and perform `put`, `get` and
  `delete` transactions ([idb.ts:open], [idb.ts:putHandle], [idb.ts:getHandle],
  [idb.ts:forgetHandle]).
- `ensurePermission` calls `handle.queryPermission` and
  `handle.requestPermission`, which may raise a browser permission prompt
  ([idb.ts:ensurePermission]).
- The library store reads and writes `sdcodex.library.v1` from `loadScanned`
  and `persist` ([library.ts:loadScanned], [library.ts:persist]).
- The queue store reads and writes `sdcodex.queue.v1` and
  `sdcodex.queue.paused.v1` ([queue.ts:loadQueue], [queue.ts:saveQueue],
  [queue.ts:isPaused], [queue.ts:setPaused]).
- `finishScan` schedules a 4000 ms timer that clears the state and emits
  ([scanstate.ts:finishScan]).
- The scan state and scan log modules notify their subscribers synchronously
  on every mutation ([scanstate.ts:emit], [scanlog.ts:pushScanLog]).

## Verification

- Run: `npm run build` (from `app/`; this package has no test script —
  `npm run lint` is the lint target).
