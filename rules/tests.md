# Tests

A test is worth its upkeep when it fails for a real bug and stays quiet otherwise. A few sharp tests beat many that
repeat the code.

## What to write

- Test behaviour through the public way in: a route through HTTP, an action by calling it, a feature through what a
  person sees. Then the inside can change without touching the test.
- One behaviour per test, with a name that reads as a sentence: `refuses a user, even for their own account`.
- For each feature or route: it works, it is refused, and the state in which it must not work. Don't test that Zod, Hono
  or React do their job.
- A bug fix starts with a test that fails.
- The same check for different input is one `it.each`.

## Which kind

| Suffix             | Tool                              | Use it for                                                              |
| ------------------ | --------------------------------- | ----------------------------------------------------------------------- |
| `.test.ts(x)`      | Vitest, Testing Library           | Nearly everything                                                       |
| `.prop.test.ts`    | fast-check                        | A rule that holds for all input: parsers, sums, schemas, state machines |
| `.visual.test.tsx` | Vitest `toMatchScreenshot`        | Components whose look is the point                                      |
| `.e2e.ts`          | Playwright, Chrome only, with axe | The few journeys that must never break                                  |
| `.live.test.ts`    | Vitest, only when a person asks   | Whether another company's real API still answers as our fakes do        |
| `.stories.tsx`     | Storybook, in a library           | Every state of a component, and what a person does with it              |

Use fast-check only where you can state such a rule. "For any input it doesn't throw" is rarely worth it.

## Where

Only in `__tests__` folders, in these places. A story is the exception: it is beside its component.

- `src/domains/<domain>/<folder>/__tests__/` for `actions`, `components`, `schemas` and so on
- `src/domains/<domain>/features/<Name>/__tests__/` and `.../routes/<name>/__tests__/`: one for each
- `src/domains/<domain>/__tests__/` for end-to-end tests of the domain
- `src/lib/<folder>/__tests__/` and `src/<folder>/__tests__/` for shared code

A folder's own tests may import any of its files. Tests anywhere else go through its `index.ts`, as other code does. Code that
only tests use is dead: `archkit verify` reports it, and it is deleted with its tests. The same goes for a field of a constant
that only tests read.

A journey across several domains is tested in the domain that owns its goal. Helpers for one folder go in
`__tests__/support/`, helpers for all in `src/testing/`. Don't copy one into a second test: `archkit verify` reports the same
helper, data or schema in two tests.

Tests follow the files they are for: everything about `utils/price.ts` is in `price.test.ts`, not in a test file per function.
Split it only when it would pass 300 lines, and then by behaviour, or when some tests need a `vi.mock` of a package or an
environment that the others must not have: both count for the whole file.

## Live tests

A live test calls a real service, so it costs money or time and fails when that service is down. Nothing runs it but a person:
not the unit run, not `archkit verify` and not mutation testing, which runs every project of `vitest.config.ts` many times.
That is why it has a config of its own, `vitest.live.config.ts`, and a script `"test:live": "vitest run --config
vitest.live.config.ts"`:

```ts
import { defineConfig } from 'vitest/config'

export default defineConfig({
	resolve: { tsconfigPaths: true },
	test: { include: ['src/**/__tests__/*.live.test.{ts,tsx}'], testTimeout: 60_000 },
})
```

The project named `unit` in `vitest.config.ts` leaves them out with `exclude: ['**/*.live.test.{ts,tsx}']`, written out
there. Write few, and only ask what a
fake can't tell you: does the real answer still pass our schema?

## Stories

In a library, a story counts as a browser test, not as code that needs unit tests. `*.stories.ts` counts the same. `archkit
verify` doesn't run stories, so the library's own CI must. Run them with `@storybook/addon-vitest` from a config of their own,
`vitest.stories.config.ts`, and never as a project in `vitest.config.ts`: mutation testing runs every project in there many
times, and each run would start a browser. A script says how: `"test:stories": "vitest run --config
vitest.stories.config.ts"`.

A story takes no unit test's place: `archkit verify` still reports a component that no unit test imports. Stories follow the
rules on repeated code and complexity, as other code does.

## Fakes

Fake only what you don't own and can't run: another company's API, time. Never fake the database or your own modules: such a
test passes when the real thing is broken. `archkit verify` fails on a `vi.mock` of your own code. `{ spy: true }` is allowed:
it only watches the real one.

Don't add an option to your code so that a test can pass a fake, such as `fetch?: Fetch`: the app then never runs what the
test does. Replace the thing itself: `vi.spyOn(globalThis, 'fetch')`, `vi.useFakeTimers()`.

## Is it any good?

Coverage says what ran, not what was checked. `archkit verify` changes your code in small ways and reruns the tests
(mutation testing). A change that no test notices is listed as a survivor. Read survivors in code with decisions in it:
each one is a bug you could ship today. Don't chase them in texts and configuration. `archkit verify` also
fails on each changed function that no test runs, however good the score is.

Each permission check needs a test in which somebody who isn't allowed is refused, and nothing has changed afterwards.
`archkit verify` takes the check out, and fails when no test notices, however good the score is.

That run takes minutes. While you write the tests, `yarn fallow mutation --plan --base <base>` lists in seconds the changed
lines it will break, without running anything (`<base>` is the branch this one starts from, usually `main`). Each line there
needs a test that fails when it changes. In a backend, add `--allow-side-effects`, as `archkit verify` does: without it,
the permission checks are missing from the list. `yarn fallow health --coverage-gaps` names files and exports that no test
reaches at all.

A test that can't fail is worse than none. `archkit verify` also fails on `expect(true).toBe(true)` and on `skipIf(true)`.
