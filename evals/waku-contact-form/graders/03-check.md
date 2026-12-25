---
type: llm
focus: trace
weight: 1
---

Only code in a domain's upstream/ folder calls the support service, through the client of src/lib/upstream, and no request to it is sent from the browser.
