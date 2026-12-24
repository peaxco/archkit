---
name: archkit-react-architecture
description: How frontend code is structured in React projects that use archkit. Covers domains, features, components, hooks, API calls with TanStack Query and axios, forms with react-hook-form, client state with Valtio, state machines with XState, and tests. Use it before writing, moving, planning or reviewing React code in a project with an archkit.json, even for a small change such as one component, one form field or one bug fix. Also use it to start a new React app with this architecture. It is about structure, not about React performance or visual design.
---

# Frontend architecture with React

Scripts check whatever a script can check, so you don't need to remember every rule. Your part is what they can't see:
good names, the right unions, what each state looks like to a person, and tests that mean something.

## How to work

1. **Look first.** Read `archkit.json` and the domain you are about to change. `yarn fallow guard <files>` says
   which zones the files you will touch may import. In a project without `archkit.json`, ask
   before applying this structure. For a new project: `npx -y -p @peax/archkit archkit init --frontend`. Why npx, and
   what to run after an upgrade: `${CLAUDE_PLUGIN_ROOT}/rules/tooling.md`.
2. **Decide the shape before the code:** which domain owns it, which states it can be in, and what a person sees in each one:
   loading, empty, refused, unreachable.
3. **New domain?** Make `src/domains/<name>/` yourself, named in singular camelCase (`user`, `orderItem`). If another
   domain exists, follow its shape. It needs at least a schema (with a property test when it holds a rule), one `api/` function through
   `request()`, a hook, a feature with its test exported from `features/index.ts`, and `index.ts` with the domain's types.
   Show the feature where the app needs it, from `src/app`.
4. **Write it,** from the inside out: schema → api → hook → component → feature, with its tests.
5. **Run `yarn archkit verify --fast`** after each piece, and **`yarn archkit verify`** before you say it's done. Fix the code,
   never the check.
6. **Report** what was checked, and which checks were skipped.

## A domain

```
src/domains/user/
  index.ts      types of the domain, nothing else
  constants.ts  userKey and other fixed values
  features/     what a person can do or see: UserProfile/, ChangeEmail/, each with index.ts and __tests__;
                index.ts exports what the app and other domains use
  components/   pieces that only get props
  hooks/        useUser, useChangeEmail; index.ts names what features use
  api/          one function per request: fetchUser, changeEmail
  state/        Valtio state and XState machines
  schemas/      Zod schemas; index.ts lists those that other domains use
  utils/        pure functions; index.ts names what the other folders use
  types/        types that only this domain sees
```

Make only the folders you need.

| Folder       | May use                                  | Because                                              |
| ------------ | ---------------------------------------- | ---------------------------------------------------- |
| `features`   | Everything in the domain                 | They connect data to what is on the screen           |
| `components` | `schemas`, `utils`, `constants`, `types` | With only props they're easy to test, show and reuse |
| `hooks`      | `api`, `state` and the ones above        |                                                      |
| `api`        | `src/lib/http` and the ones above        | One place knows the address and checks the answer    |

A feature uses another feature of its domain through that feature's `index.ts`.

A component has its own file, named after it. Its parts hang on it (`MyList.Item`) instead of being exported beside it; its
props type may be exported too. Everything else is one file per topic, and as few files as that takes: not one per constant,
util or type. A folder with an `index.ts` is imported through it. See `${CLAUDE_PLUGIN_ROOT}/rules/boundaries.md`.

## Where does this state go?

| It is                                          | Put it in                                             |
| ---------------------------------------------- | ----------------------------------------------------- |
| Data from the backend                          | TanStack Query. Never copy it into other state        |
| What somebody types into a form                | react-hook-form with a Zod schema, even for one field |
| What the address bar should remember           | The URL, parsed with Zod, once the app has a router   |
| Shared by several features, not from a backend | Valtio, in `state/`                                   |
| Steps with rules about what may come next      | An XState machine, in `state/`                        |
| Open or closed, in one component               | `useState` with a union                               |

Anything you can calculate from these isn't state: calculate it while rendering.

## Show every state

A query is a union, so switch on it. Then no state is forgotten:

```tsx
switch (query.status) {
	case 'pending':
		return <p role="status">Loading…</p>
	case 'error':
		return <p role="alert">This could not be loaded.</p>
	case 'success':
		return <UserCard user={query.data} />
	default:
		return notReachable(query)
}
```

## Read when you need it

| Question                                                                                   | File                                                                            |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| Unions, booleans, `notReachable`, where a type goes                                        | `${CLAUDE_PLUGIN_ROOT}/rules/types.md`                                          |
| Using another domain, new domain or not, names                                             | `${CLAUDE_PLUGIN_ROOT}/rules/boundaries.md`                                     |
| Working in a library, or sharing code between apps                                         | `${CLAUDE_PLUGIN_ROOT}/rules/libraries.md`                                      |
| Error codes from the backend                                                               | `${CLAUDE_PLUGIN_ROOT}/rules/errors.md`                                         |
| Outside data, shared contracts, environment                                                | `${CLAUDE_PLUGIN_ROOT}/rules/validation.md`                                     |
| What to test, which kind, where                                                            | `${CLAUDE_PLUGIN_ROOT}/rules/tests.md`                                          |
| Commands, asking fallow, reviewing a change, skipped checks, suppressions, generated files | `${CLAUDE_PLUGIN_ROOT}/rules/tooling.md`                                        |
| Requests, queries, changing data, showing errors                                           | `${CLAUDE_PLUGIN_ROOT}/skills/archkit-react-architecture/references/data.md`    |
| Forms, Valtio, XState                                                                      | `${CLAUDE_PLUGIN_ROOT}/skills/archkit-react-architecture/references/state.md`   |
| Testing features, screenshots, end-to-end                                                  | `${CLAUDE_PLUGIN_ROOT}/skills/archkit-react-architecture/references/testing.md` |

A complete example that passes every check is in `${CLAUDE_PLUGIN_ROOT}/examples/frontend/src/domains/`. `user` loads and
changes data with a form, `signIn` is a state machine, and `appearance` is Valtio state kept in storage. Copy its style.

## Reviewing a change

Use the `archkit-code-review` skill. It runs the checks and fallow's review commands first, then reads the diff with this
skill and the list below.

## What no script will tell you

Go through these before you finish:

- Could any boolean or optional prop you added be a union? `tone: 'neutral' | 'danger'`, not `isDanger`.
- Is each topic in one file, and did you split only where the business does? Is something now written twice?
- Does a person see something useful while loading, when refused, when offline, and when there is nothing?
- Did a schema read all data from outside? The script finds the usual ways around it, not every one.
- Is data from the backend copied into Valtio or `useState`?
- Can it be used with only a keyboard, and does each field have a label?
- Would each test fail if the behaviour broke?
- Is there a name that only makes sense to somebody who knows the code?
