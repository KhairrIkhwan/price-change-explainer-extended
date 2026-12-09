## Concurrent User Capacity Testing

The Price Change Explainer Extended application was evaluated using 20 distinct authenticated procurement users in an isolated production environment.

Three rounds of simultaneous re-costing requests were conducted, resulting in a total of 60 API requests.

| Performance metric | Result |
|---|---:|
| Concurrent authenticated users | 20 |
| Testing rounds | 3 |
| Total API requests | 60 |
| 95th percentile response time | 406.34 ms |
| Maximum response time | 406.90 ms |
| Required response time | Below 1,000 ms |
| Testing outcome | PASS |

The measured 95th percentile response time was approximately 59.37% below the required performance threshold.

The results demonstrate that the application can support 20 concurrent authenticated users performing procurement re-costing operations within the specified response-time target.

Testing was conducted using temporary database records and seeded authenticated sessions. The original production database remained unaffected.

**Limitations:** The test measures authenticated API capacity. Login throughput, browser rendering performance and external AI response times were not included.

**Supporting evidence:** `logs/capacity_20_users.txt`.