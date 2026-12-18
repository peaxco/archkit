# Data from the backend

Every request takes the same way: `request()` → `api/` → hook → feature.

```ts
// api/fetchUser.ts: the address, and what we expect back
export async function fetchUser(id: string, signal: AbortSignal): Promise<User> {
	return userSchema.parse(await request({ url: `/user/${id}`, signal }))
}

// hooks/useUser.ts: caching
export function useUser(id: string) {
	return useQuery({ queryKey: userKey(id), queryFn: ({ signal }) => fetchUser(id, signal) })
}
```

- `request()` in `src/lib/http` is the only use of axios. Nobody uses `fetch`: `archkit verify` reports it. `request()` returns
  `unknown`, so you can't forget the schema.
- A WebSocket, an `EventSource` and `sendBeacon` go around `request()`, so each gets one function in `src/lib/http` too. It takes the
  address from `env.ts` and passes messages on as `unknown`. The domain's `api/` reads them with a schema.
- The schema has only the fields this app uses. In a monorepo it comes from `packages/contracts`.
- Pass `signal` on, so that a request nobody waits for any more is stopped.
- Put keys in the domain's `constants.ts`, such as `userKey(id)`, as soon as two hooks share one.

## Changing data

A mutation puts the answer into the cache (`setQueryData`) when the backend returns the changed thing. Otherwise it
invalidates the key. Disable the button while `isPending`, so that nobody sends it twice.

Show the result before the answer comes only when failing is rare and easy to undo. Then put the old value back in `onError`.

## Errors

A failed request is an `ApiError`:

```ts
type Failure = { kind: 'rejected'; status: number; code: string } | { kind: 'unreachable' }
```

Turn it into words in one function in `utils/`, like `describeChangeEmailError` in the example: a text for each code that can
happen here, one for unreachable, and a general one for everything else. With contracts, the codes are a union: use a
`switch` with `notReachable`.

Only unreachable requests are tried again. A refusal stays a refusal.

## Two rules that matter later

- Never copy query data into Valtio or `useState`. The copy gets old and nobody knows which one is right. A form is the
  exception: its `defaultValues` are a starting point.
- A query without data is not an empty list. `pending`, `error` and `[]` are three different screens.
