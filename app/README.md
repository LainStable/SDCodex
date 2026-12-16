# SDCodex frontend

The frontend is a Vite 8, React 19, TypeScript, and Tailwind CSS application. Flask serves the production build and provides the same-origin `/api` routes; Vite proxies those routes during development.

## Requirements

Use a supported Node.js release with npm. From this directory:

```bash
npm install
npm run dev
```

The development server defaults to `http://localhost:5173`. For the complete local application, run `./start.sh` from the repository root; this also starts the Flask backend on port 5000.

## Scripts

- `npm run dev` — start Vite with the configured backend proxy.
- `npm run build` — run TypeScript project checks and create the production bundle in `dist/`.
- `npm run lint` — run Oxlint.
- `npm run preview` — serve the built frontend locally for inspection.

## Application structure

- `src/views/` contains the major application screens, including Explorer, Library, Home, Settings, and the queue.
- `src/components/` contains shared UI such as navigation, model cards, and assistant controls.
- `src/lib/` contains API clients and browser persistence for authentication, themes, library records, model scanning, and downloads.
- `public/` contains static assets, including the SDCodex logo.

The application uses dark-first design tokens described in the root `DESIGN.md`. The root [README](../README.md) covers installation, authentication, plugins, and deployment. The root project [AGENTS.md](../AGENTS.md) documents the existing module layout and plugin integration conventions.
