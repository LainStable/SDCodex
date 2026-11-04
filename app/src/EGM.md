# SDCodex Frontend Shell (src)

## Overview

`src/` is the application shell of the SDCodex frontend. `main.tsx` mounts the
React tree into the `#root` element; `App.tsx` owns everything that is global to
the app: URL routing, the blocking auth gate, theme application, the installed
plugin space model, the owned-model poll, and the floating status panels.
`index.css` carries the theme token contract that every other package depends on.

## Interface

- `main.tsx` renders `<App />` inside `<StrictMode>` onto
  `document.getElementById('root')!` ([main.tsx:createRoot]).
- The default-exported shell component is [App.tsx:App]; it takes no props.
- The route shape is [App.tsx:AppRoute] —
  `{ view: ViewId; space: {kind:'core'} | {kind:'plugin'; id: string}; pluginPage: string | null; settingsTab: string }`.
- The allowed core views are enumerated by [App.tsx:viewIds]
  (`'home' | 'models' | 'library' | 'queue' | 'settings'`).
- [App.tsx:readRoute] parses the `?view` / `?plugin` / `?page` / `?tab` query
  parameters plus the persisted route into an `AppRoute`.
- [App.tsx:writeRoute] persists an `AppRoute` and pushes or replaces the browser
  URL.
- [App.tsx:versionIsNewer] is the dotted-version comparator used for update
  detection.
- Navigation entry points exposed to child views:
  [App.tsx:go], [App.tsx:goSettings], [App.tsx:openPluginSpace],
  [App.tsx:openCoreSpace], [App.tsx:openPluginTask],
  [App.tsx:navigatePluginPage], [App.tsx:assistantAction].
- The shared download entry point is [App.tsx:enqueue].
- The post-auth handler is [App.tsx:handleAuthed]; the update probe is
  [App.tsx:checkUpdates]; the installed-plugin loader is
  [App.tsx:refreshInstalled].
- The theme token contract lives in [index.css::root]: the twelve `--c-*`
  custom properties `--c-bg`, `--c-bg-lowest`, `--c-bg-low`, `--c-obsidian`,
  `--c-bg-high`, `--c-bg-highest`, `--c-ink`, `--c-ink-muted`, `--c-ink-faint`,
  `--c-primary`, `--c-secondary`, `--c-tertiary` are space-separated RGB
  triplets, with `color-scheme: dark`.
- Named themes are applied through the `.theme-<slug>` classes
  ([index.css:.theme-glacier] and siblings) plus the shared surface utilities
  `.glass-l1`, `.glass-l2` and `.edge-shimmer` ([index.css:.glass-l1]).

### Subdirectories

- `components/` — [./components/EGM.md](./components/EGM.md) — chrome, modal, shared UI.
- `data/` — [./data/EGM.md](./data/EGM.md) — static model seed data.
- `lib/` — [./lib/EGM.md](./lib/EGM.md) — browser stores and API clients.
- `views/` — [./views/EGM.md](./views/EGM.md) — the routed screens.

## Invariants

- A requested `?view` is accepted only when it appears in `viewIds`; otherwise the
  saved view (also validated against `viewIds`) is used, and the final fallback
  is `'models'` ([App.tsx:readRoute]).
- The presence of `?plugin` forces `space = {kind:'plugin', id}`; otherwise the
  space is `{kind:'core'}` ([App.tsx:readRoute]).
- `settingsTab` defaults to `'dirs'` when neither `?tab` nor a saved tab exists
  ([App.tsx:readRoute]).
- The persisted route lives under the localStorage key `sdcodex.last-route.v1`
  as `{view, plugin?, page, tab}`; in the URL, `page` is emitted only inside a
  plugin space and `tab` only for `view=settings` when the tab is not `dirs`
  ([App.tsx:writeRoute]).
- `versionIsNewer` strips everything after the first `.`/`+`/`-`, compares
  dot-separated numeric segments with missing segments treated as `0`, and
  returns `false` for equal versions ([App.tsx:versionIsNewer]).
- The auth gate starts as `hasSession() && loadProfile() !== null`; the startup
  splash renders while `!authReady`, and the bootstrap card renders when
  `authReady && !authed` ([App.tsx:App]).
- Owned-model ids are keyed `${modelId}-${versionId}` and are drawn from
  `/library` items plus local scan records; a local record contributes only when
  `s.modelId` is truthy ([App.tsx:App owned refresh effect]).
- The owned-model set is recomputed on a 30000 ms interval and guarded by a
  `live` flag so an unmount never calls `setOwnedIds`
  ([App.tsx:App owned refresh effect]).
- `sidebarPinned` initialises from `sdcodex.sidebar-pinned.v1 === 'true'` and
  the same key is rewritten on every change ([App.tsx:App]).
- Theme application removes every `themeClass` from `allThemes()`, always
  removes `'light'`, adds `themeClass(mdTheme)`, and sets
  `root.style.colorScheme` from `findTheme(mdTheme)?.mode ?? 'dark'`
  ([App.tsx:App theme effect]).
- The Settings view is remounted with `key={`${settingsTab}:${settingsNonce}`}`
  so re-clicking the badge re-runs the tab ([App.tsx:App render]).
- Core views render only when `space.kind === 'core'`; a plugin space renders
  `PluginView`, or the literal text `Plugin not installed.` when the plugin id is
  absent from `installed` ([App.tsx:App render]).
- `refreshInstalled` returns the space to core when the plugin disappears and
  stops retrying once `checked` is true ([App.tsx:refreshInstalled]).
- The installed-plugin retry is capped: it only runs while
  `installedRetryRef.current < 40` and no timer is pending, with a 2000 ms delay
  for the first 5 attempts, 4000 ms for the next 10, then 8000 ms
  ([App.tsx:refreshInstalled]).
- A download is POSTed to the backend only when both `modelId` and `versionId`
  are truthy; the local queue entry is always staged first via `addToQueue`
  ([App.tsx:enqueue]).
- `assistantAction` is a no-op for any action whose `type` is not `'search'`; a
  search forces the core space, the `models` view, and bumps
  `creatorSearch.token` ([App.tsx:assistantAction]).
- `queuedIds` is the memoised `Set` of queue ids and the sidebar badge count is
  `queue.length` ([App.tsx:App]).
- Server truth resolves before content: `fetchServerAuth` runs at startup and a
  server user with `authed` is adopted, the full profile pulled, settings pulled,
  and `authed` set before `authReady` ([App.tsx:App startup effect]).
- The OIDC return path is exactly `window.location.pathname === '/auth/oidc/callback'`;
  a `code` + `state` pair goes through `completeOidcCallback` and a provider
  `error` becomes `callbackMsg` ([App.tsx:App startup effect]).
- `installMode` accepts only `'docker'` or `'local'` (`runtime_mode` preferred
  over `mode`) and keeps the `'local'` fallback on failure
  ([App.tsx:App install-mode effect]).
- The global `/` shortcut focuses the first `[data-search]` element only when no
  ctrl/meta/alt modifier is held and the event target is not an
  `INPUT`/`TEXTAREA`/`SELECT` ([App.tsx:App keydown effect]).
- Server settings are pulled only once `authed` is true
  ([App.tsx:App authed effect]).
- Assistant status is polled only while `authed`, and `model` is blanked when
  `configured` is false ([App.tsx:App assistant effect]).
- `BootstrapCard` receives `existing` from `profile`/`serverAuth`, with
  `serverBootstrap` defaulting to `true` when `serverAuth` is null
  ([App.tsx:App render]).

## Side Effects

- `writeRoute` writes localStorage `sdcodex.last-route.v1` and calls
  `window.history.pushState` (or `replaceState` when `replace` is true)
  ([App.tsx:writeRoute]).
- `readRoute` reads localStorage `sdcodex.last-route.v1`
  ([App.tsx:readRoute]).
- The pinned state is written to localStorage `sdcodex.sidebar-pinned.v1` on
  every change ([App.tsx:App pinned effect]).
- The owned-model refresh performs dynamic imports of `./lib/backend` and
  `./lib/library`, calls `backendAvailable()`, `apiGet('/library')` and
  `loadScanned()`, on a 30 s `setInterval` cleared on unmount
  ([App.tsx:App owned refresh effect]).
- The theme effect mutates the DOM: it creates or reuses
  `<style id="sdcodex-custom-themes">`, sets its `textContent` to
  `customThemeCss()`, edits `document.documentElement.classList` and
  `.style.colorScheme`, and calls `saveThemePayload(mdTheme)` so plugin iframes
  receive the palette ([App.tsx:App theme effect]).
- Window listeners registered and removed by the shell: `popstate`
  ([App.tsx:App popstate effect]), `THEME_CHANGED_EVENT` and
  `THEME_LIBRARY_EVENT` ([App.tsx:App theme-listener effect]), `LOGIN_BG_EVENT`
  and `storage` ([App.tsx:App login-bg effect]),
  `'sdcodex:install-mode-changed'` ([App.tsx:App install-mode effect]),
  `'sdcodex:plugins-changed'` and `focus` ([App.tsx:App plugins effect]),
  `'sdcodex:assistant-changed'` ([App.tsx:App assistant effect]) and `keydown`
  ([App.tsx:App keydown effect]).
- The startup effect calls `completeOidcCallback(code, state)`,
  `window.history.replaceState(null,'','/')`, `fetchServerAuth()`,
  `adoptServerUser()`, `pullServerProfile()`, `pullSettings()` and
  `refreshInstalled()` ([App.tsx:App startup effect]).
- `refreshServerAuth` calls `fetchServerAuth()`, `adoptServerUser()` and
  `pullServerProfile()` ([App.tsx:refreshServerAuth]).
- `handleAuthed` awaits `pullSettings()`, then `pullServerProfile()`, then
  `refreshInstalled()` ([App.tsx:handleAuthed]).
- `checkUpdates` performs dynamic imports of `./lib/backend` and `./lib/plugins`
  and calls `backendAvailable()`, `apiGet('/health')`, `fetchCatalog()`,
  `apiGet('/updates/check')` and `apiGet('/plugins')`
  ([App.tsx:checkUpdates]).
- The authed effect calls `pullSettings()`, `getApiKey()` and `fetchMe(key)`,
  then `setApiUser(username)` ([App.tsx:App authed effect]).
- The install-mode effect calls `apiGet('/system/install-mode')`
  ([App.tsx:App install-mode effect]).
- The assistant effect dynamically imports `getAssistantStatus()` from
  `./lib/assistant` ([App.tsx:App assistant effect]).
- `enqueue` calls `setQueue(addToQueue(item))` and, when ids exist,
  `backendAvailable()` plus `apiPost('/downloads', {modelId, versionId})`
  ([App.tsx:enqueue]).
- `refreshInstalled` dynamically imports `fetchInstalled()`, calls `setInstalled`
  and `setSpace`, triggers `checkUpdates()`, and schedules `setTimeout` retries
  ([App.tsx:refreshInstalled]).
- Signing out calls `backendLogout()` then `endSession()` and sets `authed` to
  false, keeping the local account row ([App.tsx:App Topbar onSignOut]).
- Queue handlers mutate state through `removeFromQueue(id)`, `clearCompleted()`
  and `clearQueue()` ([App.tsx:App Queue render]).
- The `ModelModal` callbacks call `deleteScanned(modelId, versionId)` and bump
  `libKey` ([App.tsx:App ModelModal render]).
- `main.tsx` performs the root render into `#root`
  ([main.tsx:createRoot]).
- `index.css` declares the `:root` `--c-*` defaults, the per-theme overrides and
  the glass utilities, so a theme-class change restyles every consumer at
  runtime ([index.css::root]).

## Verification

- Run: `npm run build` (from `app/`; this package has no test script —
  `npm run lint` is the lint target).
