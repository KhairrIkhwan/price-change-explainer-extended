# Price Change Explainer Extended

Scenario 2 is the supplier and procurement workspace for the Price Change Explainer capstone. It imports a catalog from SAP exports, records and reviews supplier price changes, re-costs products against an imported financial snapshot, and produces a source-linked explanation.

- [Setup, Windows and Docker operations](docs/operations.md)
- [Architecture and financial data flow](docs/architecture.md)
- [Submission index and verification evidence](submission/README.md)

## Run locally

Use Node.js 26 and npm. From the repository root:

```sh
npm ci
npm run build
HOST=127.0.0.1 PORT=3001 node --env-file-if-exists=.env .output/server/index.mjs
```

Open [http://127.0.0.1:3001](http://127.0.0.1:3001) and create the first administrator. The development command is `npm run dev -- --host 127.0.0.1 --port 3001`. For native configuration, copy `.env.example` to `.env` and set the applicable values. See the operations guide for commercial data and AI settings.

## Run with Docker Compose

```sh
docker compose up -d --build --wait
docker compose exec procurement node scripts/bootstrap-admin.mjs
```

Sign in at [http://127.0.0.1:3001](http://127.0.0.1:3001). The terminal command connects to the server inside the container and prompts for the first administrator's password without echoing it. Compose keeps application data in a named volume.

## Verify

```sh
npx playwright install chromium
npm run lint
npx nuxt typecheck
npm test
node scripts/demo.mjs
```

The default suite uses isolated synthetic data to check the production build, API, roles, browser workflow and 20 authenticated concurrent users. On Linux, install Chromium system dependencies using the [Playwright instructions](https://playwright.dev/docs/browsers#install-system-dependencies).
