# Capstone submission index

This repository delivers the Scenario 2 application and its reproducible verification. The walkthrough and Windows x64 installer are distributed through the [private GitHub release](https://github.com/KhairrIkhwan/price-change-explainer-extended/releases/tag/scenario2-v0.1.1). The original Scenario 1 project and capstone handbook are separate course inputs.

| Roadmap | Status and evidence |
|---|---|
| A–J | Awaiting the original Scenario 1 source. The financial engine, dashboard, reports and setup could not be independently reproduced here. |
| K–R | Scenario 2 supplier submission, role-based review, approved-price re-costing, SAP catalog export import, and local source-linked explanation are covered by the test suite and synthetic walkthrough. Live supplier/SAP records and paid model calls require the original dataset and provider access. |
| S1–S5 | Docker Compose starts on loopback with a persistent volume. The verification workflow exercises first-run bootstrap, login, backup and restore, and container replacement. Application role controls and AI budget logic are covered by the automated suite. |
| T1–T9 | GitHub Actions runs lint, typecheck, production dependency audit, unit and API regression tests, and Chromium end-to-end tests. Separate jobs build and test Docker and the actual Windows installer. |
| U | [Live model evaluation procedure](ai-evaluation.md) and five synthetic Scenario 2 cases are prepared. The original live runs, verified pricing and token logs were unavailable in this checkout. |
| V1–V3 | CI runs 60 API requests across three rounds with 20 distinct authenticated users against an isolated fixture. See the test log for p95 and maximum versus the 1,000 ms p95 threshold. |
| V4 | The release evidence includes ten browser timing runs. A [paired study protocol](time-saving-study.md) and [recording sheet](time-saving-runs.csv) are ready for human baseline and application observations. |
| W–X | See the [operations guide](../docs/operations.md) and [architecture](../docs/architecture.md). The Windows workflow verifies clean install, first administrator, login, restart and uninstall data retention. |
| Y | GitHub hosts the Scenario 2 source, verification runs, Windows installer and fictional walkthrough. Scenario 1 repository, installer and walkthrough remain dependent on its source archive. |
| Z | The Scenario 2 review package and evidence are assembled. Final course submission depends on the course brief, remaining evidence and submission destination. |

The draft files in this directory preserve earlier project notes. Use the release evidence for measurements taken from this checkout.
