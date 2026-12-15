---
tags: [archkit]
max_turns: 150
timeout_seconds: 3000
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Please build a page for team invitations. It shows the pending invitations and has a form to invite somebody by email with a role (admin or member). Each invitation can be cancelled. The API is there already: GET /invitations returns [{id, email, role, invitedAt}], POST /invitations takes {email, role} and returns the new one, or 409 with {"code":"ALREADY_INVITED"}, and DELETE /invitations/:id returns 204, or 404 {"code":"INVITATION_NOT_FOUND"} if it's gone already. Show it on the start page.
