# Scenario 2 architecture

```mermaid
flowchart LR
  S["SAP catalog exports"] -->|Administrator import| W["Nuxt / Nitro workspace API"]
  H["Scenario 1 financial importer"] --> F["Financial snapshot JSON"]
  SUP["Supplier"] -->|Submit a dated price and reason| W
  MAN["Item manager"] -->|Approve or reject| W
  W --> DB[("SQLite: accounts, prices, audit and AI usage")]
  DB -->|Approved prices effective on the requested date| R["Decimal re-costing"]
  F -->|BOM, conditions, exchange rates and source rows| R
  R --> E["Server-rendered explanation"]
  E -->|Optional evidence ranking| AI["Configured OpenAI model"]
  AI -->|Component IDs only| E
  R --> P["Procurement workspace"]
  E --> P
```

| Layer | Responsibility |
|---|---|
| [Nuxt UI](../app) | Administrator setup, supplier submissions, item-manager review, procurement cost analysis and CSV export. |
| [Workspace API](../server/api/workspace) | Role-specific data, SAP catalog import, approved-price export and reviewed submissions. |
| [Financial snapshot](../scripts/import_financial_data.py) | Creates a versioned JSON snapshot using the adjacent Scenario 1 analysis and SAP parsers. |
| [Re-costing](../server/utils/recost.ts) | Uses Decimal arithmetic. Reconciles the SAP cost using eligible price conditions and exchange rates, then adds the quantity-weighted impact of approved changes to the recorded SAP cost. Pending, rejected and future-effective submissions are excluded. |
| [Explanation](../server/utils/explanation.ts) | Renders reconciled amounts, source rows and original supplier reasons. Missing or partial evidence and unverified baselines remain visible. |
| [SQLite](../server/utils/db.ts) | Persists accounts, sessions, supplier mappings, submissions and append-only audit records. The AI budget records reservations and metered usage in the same database. |
| [Deployment](../Dockerfile) | A nonroot Docker image or a per-user Windows installer, with runtime data stored outside the bundled application. |

For the synthetic demonstration, the approved MYR 48,664.80 per 1,000 units replaces a MYR 48,108.20 per 1,000 SAP condition. At a quantity of one, the MYR 0.5566 adjustment brings the current material total to MYR 48.6648. A single-component fixture exercises the end-to-end workflow. It provides no evidence about the original supplier prices or live SAP connectivity.
