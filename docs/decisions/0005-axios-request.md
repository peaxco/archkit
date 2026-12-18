# 0005 axios behind one request()

## Decision

The frontend calls its backend through one function, `request()` in `src/lib/http`, which uses axios and returns
`unknown`. Nothing else calls axios or `fetch`; `verify` reports `fetch`.

## Why

- One place sets the base address, credentials, the request ID and how errors look, so every call behaves the same.
- Returning `unknown` means each domain's `api/` must parse the answer with a schema: a type parameter such as
  `axios.get<User>()` checks nothing.
- axios gives timeouts, cancellation with `signal`, and errors with the response attached, in every browser.

## Cost

- One more dependency than `fetch`.
- A WebSocket, an `EventSource` or `sendBeacon` needs a function of its own in `src/lib/http`.
