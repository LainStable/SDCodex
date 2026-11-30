# SDCodex frontend

The frontend is the Vite 8, React 19, TypeScript, and Tailwind application in
`app/src/`. The Flask backend serves it in production and provides same-origin
`/api` routes; Vite proxies those routes during development.

## Commands

- `npm run dev` — run the frontend development server.
- `npm run build` — type-check and create the production bundle in `dist/`.
- `npm run lint` — run Oxlint.

See the root [README](../README.md) for setup, authentication, and application
features. See [tasklist.md](../tasklist.md) for prioritized security and
stability work.
