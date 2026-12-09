# Stage U model evaluation and costs

The Scenario 2 production prompt ranks all supplied component IDs. The application renders the explanation from verified financial amounts and original evidence. The evaluation harness checks the same prompt against five fixed synthetic cases. The API tests cover rejected and future prices before they reach the ranking stage.

```sh
python scripts/evaluate_models.py --scenario 2
```

This prepares private fixtures and report templates without making API requests. To run the paid comparison, install the OpenAI Python client in an isolated environment, configure an authorised provider key, set `AI_ALLOW_EXTERNAL_DATA=true`, and run with `--run --model-a <authorised-model-id> --model-b <second-model-id>`. The harness displays the number of planned calls and takes explicit confirmation before sending them. Use `--report-only` to rebuild reports from saved results.

Record the returned model, response validity, evidence coverage, output order, input, cached input and output tokens, latency, and provider pricing date. Compare estimated per-call and monthly spending with metered billing. Exact match to the expected order is distinct from a valid alternative order containing every component. Retain raw logs locally under `logs/stage_u_private` and use reviewed summaries for submission.

The preparation run completed with five cases and zero paid requests. A two-model comparison, measured cost and billing reconciliation still require authorised live runs or the original evidence logs.
