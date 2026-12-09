# Scenario 2 operations

## First-run setup and SAP data

1. Start the native application or Docker service. Native and Windows desktop installs create the first administrator at `http://127.0.0.1:3001`. Docker uses the bootstrap command in the [README](../README.md).
2. Provide the approved SAP catalog export directory. The application reads `SE16_LFA1.txt`, `SE16_MARA.txt` and `SAP_EXPORT_PRICE_CONDITIONS.csv`. Native installs read `SAP_EXPORT_DIR`, or use an adjacent `Capstone1_student/exports` directory by default. On Docker, set `PCE_SAP_EXPORT_DIR` to the absolute host path and use `docker compose -f docker-compose.yml -f docker-compose.sap.yml up -d --build --wait`. Use the same Compose arguments when managing that service.
3. Sign in as the administrator and select **Import catalog**. Check reported unknown supplier/material links against the exports and correct source-data assignments before creating supplier accounts. Create separate supplier, item manager and procurement accounts from the administrator workspace.
4. Generate `financial_data.json` using `python scripts/import_financial_data.py` with the Scenario 1 project and its dependencies in an adjacent `price-change-explainer` checkout. Native installs use `.data/financial_data.json` by default. The app reads the current snapshot on each analysis request. Test the conversion against a known product before accepting the imported snapshot.
5. Place the financial snapshot in the configured data directory. Windows uses `%LOCALAPPDATA%\PriceChangeExplainerExtended\data`. Docker uses `/app/data` in the named volume. To copy it into Docker with the service running, stage it in the volume and then rename it atomically.

```sh
docker compose cp .data/financial_data.json procurement:/tmp/pce-financial.json
docker compose exec procurement sh -c 'cp /tmp/pce-financial.json /app/data/financial_data.next && mv /app/data/financial_data.next /app/data/financial_data.json && rm /tmp/pce-financial.json'
```

## Windows x64 installer

Download the Windows installer from the project's private GitHub release. Install under your Windows account and use the **Price Change Explainer Extended** Start menu shortcut. The shortcut starts the bundled Node server on loopback and opens your browser after the health check passes. **Stop Price Change Explainer Extended** stops that installed instance. Stop the application before upgrading.

To configure SAP exports or AI, create `settings.env` in `%LOCALAPPDATA%\PriceChangeExplainerExtended` using the installed `settings.env.example`. Stop and restart after changing settings. The data folder and configuration persist after uninstall. The installer is unsigned and is intended for the course's private distribution.

## Backup and recovery

Pause application writes and financial imports for a consistent snapshot. For native and Windows installs, use Node 26 or the Windows bundled `node.exe`.

```sh
node scripts/data-snapshot.mjs backup .data ./snapshot-2026-12-09
node scripts/data-snapshot.mjs restore ./snapshot-2026-12-09 ./recovered-data
```

Restore into a new directory and verify it before switching the app's `DATA_DIR`. For Windows, run the script from the install folder and use the Windows application data path. After verifying the restored copy, stop the app, move the original data directory aside, and rename the recovered directory to `data`.

For Docker, an operator can take a SQLite snapshot while the container is running. Pause writes and imports, choose an unused snapshot path, copy the result out of the container, and keep the backup under the same access controls as the database.

```sh
docker compose exec procurement node scripts/data-snapshot.mjs backup /app/data /tmp/pce-snapshot
docker compose cp procurement:/tmp/pce-snapshot ./snapshot-2026-12-09
docker compose exec procurement rm -r /tmp/pce-snapshot
```

For a Docker recovery, restore to a separate Linux data directory to verify the backup first. Stop the normal service, retain its original volume, and start a separate Compose project with a fresh volume. With that service briefly running, stage the backup inside the container with `docker compose cp`, then run the snapshot tool to restore to an unused subdirectory of `/app/data`. Add a Compose override with `services.procurement.environment.DATA_DIR` set to that subdirectory and recreate the service. Verify an existing login, known product totals and audit history before returning the service to use.

## Optional external AI

Local explanations work without a provider. For AI assistance, set `AI_ALLOW_EXTERNAL_DATA=true`, the authorised OpenAI key and model, matching `AI_PRICING_MODEL`, both USD prices per million tokens, and `AI_DAILY_COST_CAP_USD`. The user confirms they are authorised before the browser requests AI assistance. Model replies only rank existing component IDs. If the provider, pricing, validation or budget check fails, the server presents the local explanation.
