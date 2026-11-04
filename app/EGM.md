# SDCodex Frontend (app)

## Overview

The `app/` directory is the SDCodex frontend: a single-page React 19 + TypeScript
application built by Vite 8 and styled with Tailwind 3. It is the browser half of a
two-tier system — the Flask backend in `backend/` owns durable state (users,
settings, downloads, library rows, plugin manifests) while this package owns the
user interface, browser-local caches, and the File System Access API scan path.

The app is organized as a small tree of contracts:

- `src/` — the application shell and every screen.
- `src/lib/` — browser-side stores and API clients (the "service layer").
- `src/components/` — reusable chrome and shared UI primitives.
- `src/views/` — the routed screens.
- `src/data/` — static seed data.

## Interface

- Build and dev entry points are declared in [package.json:scripts] —
  `dev` (`vite`), `build` (`tsc -b && vite build`), `lint` (`oxlint`),
  `preview` (`vite preview`). The package is ESM (`[package.json:type]`).
- The Vite config is the exported default from [vite.config.ts:default export defineConfig(...)];
  it registers the React plugin ([vite.config.ts:plugins]) and the dev-server proxy
  table ([vite.config.ts:server.proxy]) which routes `/civitai`, `/civitai-red`,
  `/api`, `/gdl`, `/gallery`, `/ai-renamer`, `/rembg` and `/comfy-caption` to
  `https://civitai.com`, `https://civitai.red` and `http://127.0.0.1:5000`.
- The dev server accepts any `Host` header ([vite.config.ts:server.allowedHosts]).
- Tailwind is configured by the exported default in
  [tailwind.config.js:default export { content, theme.extend, plugins: [] }];
  the content globs are [tailwind.config.js:content] and the design tokens live
  under [tailwind.config.js:theme.extend.colors] and
  [tailwind.config.js:theme.extend.fontFamily].
- PostCSS is configured by the exported default in
  [postcss.config.js:default export plugins {tailwindcss:{}, autoprefixer:{}}].
- The HTML shell mounts React into `[index.html:#root]` and loads the entry module
  `[index.html:module script /src/main.tsx]`.
- The TypeScript project is solution-style: [tsconfig.json:files [] + references]
  builds [tsconfig.app.json:include ["src"]] and [tsconfig.node.json:include ["vite.config.ts"]].
- Lint rules live in [.oxlintrc.json:rules].

### Subdirectories

- `src/` — [./src/EGM.md](./src/EGM.md) — app shell, routing, theme application, auth gate.
- `src/components/` — [./src/components/EGM.md](./src/components/EGM.md) — chrome, modal, badges, assistant UI.
- `src/data/` — [./src/data/EGM.md](./src/data/EGM.md) — static model seed data.
- `src/lib/` — [./src/lib/EGM.md](./src/lib/EGM.md) — browser stores and API clients.
- `src/views/` — [./src/views/EGM.md](./src/views/EGM.md) — the routed screens.

## Invariants

- Civitai calls must stay same-origin: the Civitai preflight rejects browser
  `Authorization` headers (`OPTIONS` → 405), so key-authenticated traffic is
  proxied through `/civitai` (or `/civitai-red`) in dev and through the
  same-origin `/api/civitai` relay in production
  ([vite.config.ts:proxy '/civitai']).
- The `/api` proxy targets the Flask backend on `127.0.0.1:5000` and the frontend
  relies on same-origin delivery so the session cookie applies
  ([vite.config.ts:proxy '/api']).
- Every plugin API namespace (`/gdl`, `/gallery`, `/ai-renamer`, `/rembg`,
  `/comfy-caption`) is served by that same backend
  ([vite.config.ts:proxy '/gdl'|'/gallery'|'/ai-renamer'|'/rembg'|'/comfy-caption']).
- All colour tokens resolve through CSS custom properties `--c-<name>` with an
  `<alpha-value>` slot so a `.theme-*` block recolours every opacity variant
  ([tailwind.config.js:v(name)]).
- Only `./index.html` and `./src/**/*.{ts,tsx}` are scanned for utility classes;
  classes used elsewhere are never emitted ([tailwind.config.js:content]).
- The React mount node id is `#root` and the entry module is `/src/main.tsx`
  ([index.html:#root mount div], [index.html:module script /src/main.tsx]).
- Type-checking must pass for both TypeScript projects before the Vite build runs
  ([package.json:build = tsc -b && vite build]); `tsconfig.app.json` sets
  `noUnusedLocals`, `noUnusedParameters` and `erasableSyntaxOnly`, so unused
  locals and non-erasable syntax fail the build.
- The package is ESM, so every `*.config.js` file uses `export default`
  ([package.json:type = module]).

## Side Effects

- The Vite dev server binds a port and proxies every matching request to the
  configured remote or local targets ([vite.config.ts:server.proxy]).
- The dev server accepts requests for any hostname
  ([vite.config.ts:server.allowedHosts:true]).
- Tailwind and PostCSS scan and transform source files on disk at build/dev time
  ([tailwind.config.js:content], [postcss.config.js:tailwindcss + autoprefixer]).
- The browser fetches the Google Fonts stylesheet, the web app manifest and the
  favicon set at runtime ([index.html:Google Fonts stylesheet link],
  [index.html:link rel=manifest /site.webmanifest],
  [index.html:favicon/apple-touch-icon links]).
- `npm run build` writes the bundle to `dist/` and the incremental TypeScript
  build info to `./node_modules/.tmp/*.tsbuildinfo`
  ([tsconfig.app.json:tsBuildInfoFile]).

## Verification

- Run: `npm run build` (from `app/`; this package has no test script —
  `npm run lint` is the lint target).
