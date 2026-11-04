# SDCodex UI Components (components)

## Overview

`components/` holds the reusable presentation layer of the SDCodex frontend:
the application chrome (sidebar rail, topbar, user fan, buttons), the floating
model detail modal, the assistant chat bar and its settings panels, the avatar
cropper, the plugin icon renderer, and the shared model badges.

## Interface

### chrome

- [chrome.tsx:ViewId] — exported union type:
  `'home' | 'models' | 'library' | 'queue' | 'settings'`.
- [chrome.tsx:NAV] — exported nav array of `{id: ViewId, label, soon?}`.
- [chrome.tsx:UpdateState] — exported interface
  `{core, plugins, newPluginAvailable, checking: boolean}`.
- [chrome.tsx:Sidebar] — the 64px icon rail that widens to 240px on hover;
  props `view`, `go`, `pinned`, `onTogglePin`, `queueCount`, `version`,
  `updates`, `onGoPlugins`, `space`, `plugins`, `pluginPage`, `onPluginPage`.
- [chrome.tsx:MobileNav] — props `view`, `go`; renders the nav below `md`.
- [chrome.tsx:UserMenu] — props `go`, `profileLabel`, `avatarUrl`, `signedIn`,
  `onSignOut`, `space`, `plugins`, `onSpaceCore`, `onSpacePlugin`.
- [chrome.tsx:Topbar] — props `installMode?`, `go`, `profileLabel`,
  `avatarUrl`, `signedIn`, `onSignOut`, `space`, `plugins`, `onSpaceCore`,
  `onSpacePlugin`, `assistant?`.
- [chrome.tsx:CivitaiAccountStatus] — the `@user` / `Unverified` / `Signed out` chip.
- [chrome.tsx:PageHeader] — props `title`, `subtitle`, `meta?`, `actions?`.
- [chrome.tsx:PrimaryButton], [chrome.tsx:GhostButton], [chrome.tsx:DangerButton] —
  button wrappers over `React.ButtonHTMLAttributes<HTMLButtonElement>`.
- [chrome.tsx:Stat] — props `{label: string, value: string}`.
- [chrome.tsx:SearchInput] — props `value`, `onChange`, `placeholder`; sets `data-search`.
- [chrome.tsx:FilterPills] — generic over `T extends string`; props `options`,
  `active`, `onPick`, `activeColor?`.
- [chrome.tsx:BaseCloud] — props `options`, `active`, `onToggle`, `onClear`.

### model modal

- [ModelModal.tsx:ModalTarget] — exported discriminated union:
  `{kind:'civitai', modelId}` or `{kind:'local', title, type, hash?, size?,
  path?, params?, modelId?, versionId?, record?, rowId?, dirKey?, imageName?,
  relativePath?}`.
- [ModelModal.tsx:AdoptedMatch] — exported interface
  `{modelId, versionId, name, type, baseModel}`.
- [ModelModal.tsx:adoptMatch] — exported async function
  `(target, m: AdoptedMatch, onLibraryChanged) => Promise<void>`.
- [ModelModal.tsx:ModelModal] — the default-exported floating detail modal;
  props `target`, `onClose`, `onQueue`, `queuedIds`, `ownedIds`,
  `onSearchCreator`, `onForgetLocal?`, `onLibraryChanged?`.

### assistant

- [assistantBar.tsx:AssistantBar] — props `onAction: (action: AssistantAction) => void`,
  `model?: string`; the topbar chat entry plus its floating conversation card.
- [assistantPanels.tsx:AssistantPanel] — props `{isAdmin: boolean}`; the Settings → System
  assistant endpoint panel.
- [assistantPanels.tsx:McpPanel] — props `{isAdmin: boolean}`; the MCP server panel with
  endpoint, token and client-config snippet.

### avatar and icons

- [AvatarCrop.tsx:AvatarCrop] — default export; props `src`, `onCancel`,
  `onDone: (dataUrl: string) => void`.
- [fanIcon.tsx:FanIcon] — props `icon?: string`, `name: string`, `className?: string`.

### shared badges

- [ui.tsx:hexToRgba] — `(hex: string, alpha: number) => string`.
- [ui.tsx:TypeBadge] — props `{type: string, color?: string}`.
- [ui.tsx:BaseModelBadge] — props `{baseModel?: string | null, fallback?: string, className?: string}`.
- [ui.tsx:Stars] — props `{rating: number}`.

## Invariants

- The sidebar is open only when `pinned || hovered`, and blur collapses it only
  when focus leaves the element ([chrome.tsx:Sidebar]).
- The rail geometry is fixed: the `aside` is `w-16` closed and `w-60` open, and
  the inner column stays `w-60` so icons remain centred in the 64px rail while
  labels are only opacity-revealed ([chrome.tsx:Sidebar]).
- The layout spacer does **not** follow the open state: it is `w-60` only when
  the rail is pinned, and `w-16` otherwise. Hover expansion therefore overlays
  the page instead of reserving the expanded column, so only a pinned bar
  reserves layout width ([chrome.tsx:Sidebar]).
- The label column and the storage/version footer render only in the expanded
  branch; the collapsed branch shows a `w-8` bar and icon-only update buttons
  ([chrome.tsx:Sidebar]).
- The gallery source rail renders only when the active plugin id is `gallery`
  and `gallerySources` is non-empty ([chrome.tsx:Sidebar]).
- The queue badge is clamped: a count above 99 renders `99+` and the badge is
  hidden at zero ([chrome.tsx:Sidebar]).
- The user fan geometry is fixed: `angle = n<=1 ? 135 : 180 - (90*i)/(n-1)`,
  `idealRadius = 108 + n*18`, `maxRadius = max(120, min(viewport.w*0.38,
  viewport.h-180))`, `stagger = min(48, radius*0.18)`, and odd-index items use
  `radius - stagger` ([chrome.tsx:UserMenu]).
- The `models` core-space fan item is included only when `plugins.length > 0`
  ([chrome.tsx:UserMenu]).
- `installMode` defaults to `'local'`, and the topbar search input is replaced
  by `AssistantBar` only when `assistant?.configured` is true
  ([chrome.tsx:Topbar]).
- The Civitai account label precedence is apiUser → `@user`, else a saved key →
  `Unverified`, else `Signed out` ([chrome.tsx:CivitaiAccountStatus]).
- `FilterPills` colours only the active pill, using `option.color ?? activeColor`;
  unselected pills stay neutral ([chrome.tsx:FilterPills]).
- `ModalTarget` carries only `modelId` in its `civitai` variant; every optional
  local metadata field exists only in the `local` variant
  ([ModelModal.tsx:ModalTarget]).
- In the modal, `modelId = adoptedId ?? (target.kind === 'civitai' ?
  target.modelId : target.modelId ?? 0)`; the local-only update screen renders
  only when `target.kind === 'local' && !modelId`
  ([ModelModal.tsx:ModelModal]).
- The initial version resolves to `adoptedVersionId ?? target.versionId` when
  that version exists in `modelVersions`, otherwise `modelVersions[0]`
  ([ModelModal.tsx:ModelModal]).
- Escape closes the lightbox first and only then calls `onClose`
  ([ModelModal.tsx:ModelModal]).
- The wheel handler binds only when `images.length >= 2` and cycles by
  `(i + (deltaY>0 ? 1 : images.length-1)) % images.length`
  ([ModelModal.tsx:ModelModal]).
- Body scroll is captured on interaction and restored only when
  `|el.scrollTop - target| > 2` ([ModelModal.tsx:ModelModal]).
- The queue identity is `civitai-${model.id}-${version.id}-${f.name}`; a row is
  queued when `queuedIds` has the version prefix or the full id, and owned when
  `ownedIds` has `${model.id}-${version.id}`; the Download button is disabled
  when queued or owned and is not rendered for `target.kind === 'local'`
  ([ModelModal.tsx:ModelModal]).
- Delete renders only when `target.kind === 'local' && target.record &&
  onForgetLocal`, and calls `onForgetLocal` then `onClose`
  ([ModelModal.tsx:ModelModal]).
- `parsePngText` validates the 8-byte PNG signature
  `(137,80,78,71,13,10,26,10)` and returns `{}` on mismatch; it parses only
  `tEXt`/`iTXt`, breaks on `IEND`, skips `iTXt` when the compression flag byte
  is `1`, and stops once the offset exceeds 8 MB
  ([ModelModal.tsx:parsePngText]).
- Only the embedded generation-data keys `parameters`, `prompt` and `workflow`
  are copied out of `parsePngText`, and the API's `img.meta.prompt` /
  `negativePrompt` take precedence ([ModelModal.tsx:ModelModal]).
- `shortHash` returns `—` for an empty value and otherwise truncates to
  `${slice(0,8)}…${slice(-6)}` only when the length exceeds 12
  ([ModelModal.tsx:shortHash]).
- `isImagePreview` treats `.mp4`/`.webm`/`.mov`/`.m4v` URLs as video
  ([ModelModal.tsx:isImagePreview]).
- `formatSize` renders `—` for a null or undefined KB value, GB with two decimals
  at or above 1 GB, and MB with one decimal otherwise
  ([ModelModal.tsx:formatSize]).
- `parseCivitaiReference` accepts only the hosts `civitai.com` / `civitai.red`,
  only the path `/models/<digits>`, and requires `modelId > 0`
  ([ModelModal.tsx:parseCivitaiReference]).
- `UpdateMetadata` rejects a bare http(s) URL that is not a valid Civitai
  reference, requires the referenced `versionId` to exist in the model's
  `modelVersions`, slices the candidate list to 6, expands the version list
  instead of adopting when more than one version matches, and always re-fetches
  the full model before reporting ([ModelModal.tsx:UpdateMetadata]).
- `adoptMatch` prefers the `rowId` path over the `record` path; the `rowId` path
  throws `Backend unreachable` when `backendAvailable()` is false;
  `onLibraryChanged()` runs in every write case, and when neither `rowId` nor
  `record` exists only `onLibraryChanged` runs
  ([ModelModal.tsx:adoptMatch]).
- `saveLibraryCover` returns early for a `rowId`; otherwise it requires
  `dirKey` and `relativePath`, re-acquires the IndexedDB handle and readwrite
  permission, and throws a reconnect error when either is missing
  ([ModelModal.tsx:saveLibraryCover]).
- The saved preview filename is reused verbatim when it matches
  `/\.preview\.[^.]+$/i`, otherwise it is `${modelBase}.preview${ext}` with
  `ext` in `.png`/`.jpg`/`.webp` (fallback `.webp`); a differently named existing
  preview is removed so the folder holds exactly one image
  ([ModelModal.tsx:saveLibraryCover]).
- `rematchModel` requires either a `rowId` or `record` + `dirKey` +
  `relativePath`, otherwise it throws `This entry cannot be rematched.`; on
  success it sets the adopted ids, re-fetches the model, resets the image index
  and calls `onLibraryChanged` ([ModelModal.tsx:rematchModel]).
- `renameDiskFile` requires either a `rowId` or `dirKey` + `relativePath`,
  otherwise it throws `This entry cannot be renamed.`; an empty trimmed input is
  a no-op; on success it closes the rename editor and calls `onLibraryChanged`
  ([ModelModal.tsx:renameDiskFile]).
- The assistant bar returns early on an empty trimmed message and sends nothing
  ([assistantBar.tsx:AssistantBar]).
- Enter without Shift submits in both assistant inputs; Shift+Enter is left alone
  ([assistantBar.tsx:AssistantBar]).
- The assistant Send and follow handlers are blocked while `busy` or while the
  follow text is blank ([assistantBar.tsx:AssistantBar]).
- `setPending(null)` clears any outstanding confirmation before a request, and
  a returned `result.pending` is only re-set after the reply is stored
  ([assistantBar.tsx:AssistantBar]).
- The assistant conversation card renders only when
  `open && (busy || error || pending || turns.length > 0)`, and clearing resets
  turns, pending and error together ([assistantBar.tsx:AssistantBar]).
- Running a pending task submits `{ name: pending.tool, args: pending.args }`,
  and the pending params block renders only when `pending.params` has keys
  ([assistantBar.tsx:AssistantBar]).
- The assistant settings panel disables the base URL, model and key inputs with
  `!isAdmin`, and Save / Test / Clear with `!isAdmin || busy`
  ([assistantPanels.tsx:AssistantPanel]).
- The assistant API key is included in the save and test payloads only when
  non-blank, and is cleared from local state after a successful save
  ([assistantPanels.tsx:AssistantPanel]).
- The `Clear key` button renders only when `status?.apiKeySet`, and clearing
  sends `{clearApiKey: true}` ([assistantPanels.tsx:AssistantPanel]).
- The assistant status label is `active` only when `status?.configured`
  ([assistantPanels.tsx:AssistantPanel]).
- The MCP enabled toggle and `Rotate token` are disabled when
  `!isAdmin || busy || !settings` ([assistantPanels.tsx:McpPanel]).
- The MCP token is shown as `${token.slice(0,6)}…${token.slice(-4)}` unless it is
  revealed, and an absent token reads `not generated yet`
  ([assistantPanels.tsx:McpPanel]).
- The MCP endpoint is `window.location.origin` plus `settings.path ?? '/api/mcp'`,
  and the snippet's `Authorization` uses the token or the literal `'<token>'`
  ([assistantPanels.tsx:McpPanel]).
- A clipboard copy label is set only when `navigator.clipboard?.writeText`
  resolves ([assistantPanels.tsx:useCopy]).
- The avatar crop box is the fixed `BOX = 300` and the output canvas is exactly
  256×256 JPEG at quality 0.9 ([AvatarCrop.tsx:AvatarCrop]).
- The avatar base scale covers the box at zoom 1 (`max(BOX/w, BOX/h)`), zoom is
  limited to 1–3, and the offsets are clamped so the box stays covered
  ([AvatarCrop.tsx:AvatarCrop]).
- The avatar `Use this crop` button is disabled while busy or before the natural
  dimensions load; a new `src` resets the offset to 0 and the zoom to 1
  ([AvatarCrop.tsx:AvatarCrop]).
- `FanIcon` resolves the alias first (`ICON_ALIASES[raw]`), then falls back to
  `raw.replaceAll('_','-')`, and only renders a raw glyph when the value is
  exactly one code point — otherwise the first character of `name` is used
  ([fanIcon.tsx:FanIcon]).
- `hexToRgba` expands a 3-digit hex, parses only the first six characters, and
  falls back to `rgba(144,143,160,${alpha})` on a NaN parse
  ([ui.tsx:hexToRgba]).
- `TypeBadge` applies a supplied `color` as an inline style and otherwise uses
  `TYPE_BADGE[type]`, falling back to the grey badge classes
  ([ui.tsx:TypeBadge]).
- `BaseModelBadge` resolves `display = trimmed baseModel || trimmed fallback ||
  'unknown'` and styles the label grey when the value is exactly `unknown`
  ([ui.tsx:BaseModelBadge]).
- `Stars` renders a one-decimal rating when `rating > 0` and an em dash
  otherwise ([ui.tsx:Stars]).

## Side Effects

- `Sidebar` fetches `/gallery/api/folderframe.config.json` when the active plugin id
  is `gallery`, reading `sources` and `defaults.source`
  ([chrome.tsx:Sidebar]).
- `Sidebar` registers a `message` window listener (origin-checked against
  `window.location.origin`) handling `sdcodex:gallery-sources`
  ([chrome.tsx:Sidebar]).
- A source click queries `document.querySelectorAll('iframe')` and posts
  `{type:'sdcodex:set-source', sourceId}` to every iframe `contentWindow`
  ([chrome.tsx:Sidebar]).
- `UserMenu` registers a `resize` listener and `mousedown` / `keydown` (Escape)
  listeners only while the fan is open ([chrome.tsx:UserMenu]).
- `CivitaiAccountStatus` reads the localStorage-backed key and user and listens
  for `sdcodex:api-key-changed` and `sdcodex:api-user-changed`
  ([chrome.tsx:CivitaiAccountStatus]).
- `Topbar` mounts `AssistantBar` when `assistant.configured`, otherwise it
  renders a plain input carrying `data-search` ([chrome.tsx:Topbar]).
- The modal calls `fetchModel(modelId, signal)` with an `AbortController`
  aborted on effect cleanup ([ModelModal.tsx:ModelModal]).
- The modal fetches `img.url` as an `arrayBuffer` to parse embedded PNG text
  chunks when `img.meta` carries no prompt
  ([ModelModal.tsx:ModelModal]).
- The modal registers a `keydown` (Escape) window listener and a non-passive
  `wheel` listener on the main image element ([ModelModal.tsx:ModelModal]).
- The modal opens `https://civitai.com/models/${...}` in a new tab from the
  in-image and candidate ↗ buttons ([ModelModal.tsx:ModelModal]).
- The modal reads `getDirColors()` at mount to colour the type badges
  ([ModelModal.tsx:ModelModal]).
- `saveLibraryCover` dynamically imports `../lib/backend` and PUTs
  `/library/${rowId}/cover`; otherwise it uses IndexedDB plus the File System
  Access API (`getHandle`, `ensurePermission`, `getDirectoryHandle`,
  `getFileHandle(create:true)`, `createWritable`, `write`, `close`) and
  `removeEntry` for a stale preview ([ModelModal.tsx:saveLibraryCover]).
- `saveLibraryCover` fetches the image through `/api/proxy/image?url=<encoded>`
  when `backendAvailable()`, otherwise it fetches the Civitai URL directly and
  writes the blob to disk before calling `setScannedImageName`
  ([ModelModal.tsx:saveLibraryCover]).
- `adoptMatch` PUTs `/library/${rowId}/identify` or calls the local
  `adoptScannedMatch`, then invokes `onLibraryChanged()`
  ([ModelModal.tsx:adoptMatch]).
- `rematchModel` POSTs `/library/${rowId}/rematch` or runs
  `identifyScannedRecord` + `adoptScannedMatch`, then re-fetches the model
  ([ModelModal.tsx:rematchModel]).
- `renameDiskFile` POSTs `/library/${rowId}/rename` or runs `renameScannedFiles`,
  which rewrites the model file, both JSON sidecars and the preview on disk
  ([ModelModal.tsx:renameDiskFile]).
- `UpdateMetadata` calls `fetchModel(modelId)` for a URL reference and
  `fetchModels(...)` for a name search ([ModelModal.tsx:UpdateMetadata]).
- `htmlToText` mutates a detached `DOMParser` document, stripping script, style,
  iframe, img, video, audio, svg, object, embed and form nodes
  ([ModelModal.tsx:htmlToText]).
- The modal renders `<img>` and `<video>` elements, which trigger browser image
  and media decoding ([ModelModal.tsx:ModelModal]).
- `AssistantBar` calls `assistantChat(messages, approved)` (→ `/api/assistant/chat`)
  on every send and confirmation run ([assistantBar.tsx:AssistantBar]).
- The assistant bar scrolls its list to `scrollHeight` and focuses the follow
  input whenever the open, turns, busy, pending or error state changes
  ([assistantBar.tsx:AssistantBar]).
- `AssistantPanel` calls `getAssistantStatus()` on mount, `saveAssistantSettings(...)`
  on Save and Clear, and `testAssistant(...)` on Test connection
  ([assistantPanels.tsx:AssistantPanel]).
- `AssistantPanel` dispatches `sdcodex:assistant-changed` on the window after a
  successful save and after clearing the key
  ([assistantPanels.tsx:AssistantPanel]).
- `McpPanel` calls `getMcpSettings()` on mount and `saveMcpSettings(payload)` on
  toggle and token rotation ([assistantPanels.tsx:McpPanel]).
- `useCopy` writes to the clipboard for the endpoint, the token and the client
  config ([assistantPanels.tsx:useCopy]).
- `AvatarCrop` decodes the source into a `new Image()` on mount and again inside
  `apply()` ([AvatarCrop.tsx:AvatarCrop]).
- `AvatarCrop` creates a canvas, draws into it and calls
  `toDataURL('image/jpeg', 0.9)` to produce the emitted data URL
  ([AvatarCrop.tsx:AvatarCrop]).
- `AvatarCrop` captures the pointer on pointer down and tracks drag offsets in a
  ref ([AvatarCrop.tsx:AvatarCrop]).

## Verification

- Run: `npm run build` (from `app/`; this package has no test script —
  `npm run lint` is the lint target).
