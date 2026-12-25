---
tags: [archkit]
max_turns: 150
timeout_seconds: 3000
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Our website needs two pages. /contact has a form with an email address and a message of at most 2000 characters. It goes to our support service: POST /messages with {email, text} returns {id}, or 429 when somebody sends too many. /status shows whether our systems work: GET /status on the same service returns {state: "ok"} or {state: "degraded", since, text}. Lots of people open /status during an outage, so don't ask the service for each of them, but it may be at most a minute old. The address of the service is different in each environment.
