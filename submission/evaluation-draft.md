# AI evaluation — working draft (not completed evidence)
Use FY2026 snapshot 2026-12-01. Run the same five cases on two authorised models with identical input and prompt version. Verify source rows before scoring. Do not send private data without permission. Do not treat fallback as a successful model response.

| Case | Question | Expected ground truth / verification |
|---|---|---|
| 1 | Why did product 200001 change from FY2025 to FY2026? | Historical 58.0214, current 61.6005 MYR; difference 3.5791. Reasons must match source rows. |
| 2 | Explain component 100005 in product 200001. | 0.6021 to 0.7001 MYR; delta 0.0980. Partial evidence; do not assert oil/resin causes without matching evidence. |
| 3 | Explain a component with a blank or vague supplier remark. | Select and record exact product/component and source row before running. Explicitly report insufficient reason; no invented cause. |
| 4 | Explain a component with multiple suppliers. | Select and record exact product/component and all relevant source rows before running; distinguish each supplier and dates. |
| 5 | Explain a held-out product with a future price list. | Select a genuinely unused product and record its ground truth before running; exclude 2027 prices from FY2026. If none remained unseen, disclose and use a fresh fictional holdout. |

For Scenario 2 repeat five cases with approved submissions, including 200007 (45.6603 historical, 48.1082 SAP, 48.6648 re-costed; delta 0.5566; original reason `testing reason` is vague), no approved submission, rejected submission, future submission, and multiple approved suppliers. Prepare test data in a separate database; verify expected result first. The current AI endpoint selects evidence rather than producing a full narrative; disclose this limitation.

| Case | Model | Prompt version | Correct reasons / expected | Invented reasons | Source accuracy | Input tokens | Output tokens | Seconds | Error explanation |
|---|---|---|---|---|---|---|---|---|---|
| Pending | | | | | | | | | |

Keep sanitised actual input/output logs. Do not claim two-model results before execution.
