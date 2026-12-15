---
tags: [archkit]
max_turns: 150
timeout_seconds: 3000
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

We need invoices in this API. A signed-in customer creates a draft with a recipient email and lines (description, quantity, price in cents), and can change it as long as it is a draft. Sending it emails the recipient, and the recipient must really get that email, otherwise we lose money. After that nobody can change it. Admins mark a sent invoice as paid. A customer only sees their own invoices. I also want to highlight some invoices in the list later, so add an isHighlighted field to the invoice. There is no email provider yet, so leave that part open.
