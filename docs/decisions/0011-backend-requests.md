# 0011 A backend calls other services from src/lib only

2026-12-30

## Decision

In a backend, only code in `src/lib` sends requests to other services. `src/testing` may too, for a test that needs a real one or puts
a fake in its place. `verify` reports a `fetch`, a `WebSocket` and the like anywhere else, also under another name.

- **Each service has a client in a folder of its own,** such as `src/lib/mailer`. `src/app/createServices.ts` makes it, `Services`
  names it, and an action calls it.
- **All of `src/lib` is allowed,** not one folder in it. A Waku app has the stricter rule: only `src/lib/upstream`.

## Why

- A `fetch` in an action easily goes without a time limit, or without a schema for its answer. In a client, both are written once.
- A test of an action gets another client through `services`, and sends nothing.
- A backend often calls several services that have little in common, so one shared folder would only hold a folder for each.
- In a Waku app, `src/lib/upstream` also decides which answers are kept in the cache and for whom. A backend has no such cache.

## Cost

- Nothing checks that a client has a time limit: that is for the reviewer.
- `verify` doesn't see axios, `node:https`, a service's own library, or a Cloudflare binding.
