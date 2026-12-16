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

Use fast-check only where you can state such a rule. "For any input it doesn't throw" is rarely worth it.

## Where

Only in `__tests__` folders, in these places:

- `src/domains/<domain>/<folder>/__tests__/` for `actions`, `components`, `schemas` and so on
- `src/domains/<domain>/features/<Name>/__tests__/` and `.../routes/<name>/__tests__/`: one for each
- `src/domains/<domain>/__tests__/` for end-to-end tests of the domain
- `src/<folder>/__tests__/` for shared code

A journey across several domains is tested in the domain that owns its goal. Helpers for one folder go in
`__tests__/support/`, helpers for all in `src/testing/`.

## Fakes

Fake only what you don't own and can't run: another company's API, time. Never fake the database or your own modules: such a
test passes when the real thing is broken.

## Is it any good?

Coverage says what ran, not what was checked. `archkit verify` changes your code in small ways and reruns the tests
(mutation testing). A change that no test notices is listed as a survivor. Read survivors in code with decisions in it:
each one is a bug you could ship today. Don't chase them in texts and configuration.

That run takes minutes. While you write the tests, `yarn fallow mutation --plan --base <base>` lists in seconds the changed
lines it will break, without running anything (`<base>` is the branch this one starts from, usually `main`). Each line there
needs a test that fails when it changes. `yarn fallow health --coverage-gaps` names files and exports that no test reaches
at all.
