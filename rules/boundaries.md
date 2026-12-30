# Domains and their boundaries

Code is grouped by what it is about, not by what kind of code it is. Everything about users is in `src/domains/user`,
so a change to users touches one folder, and what a domain doesn't export can be changed freely.

## Public files

| File                                                    | Holds                      | Who may import it             |
| ------------------------------------------------------- | -------------------------- | ----------------------------- |
| `index.ts`                                              | Types of the domain, only  | Everyone                      |
| `actions/index.ts` (backend, Waku), `features/index.ts` | Code other domains may use | Domains that declared it      |
| `schemas/index.ts`                                      | Schemas others may use     | Domains that declared it      |
| `routes/index.ts` (backend, Waku)                       | What the app mounts        | `src/app` only                |
| `pages/index.ts` (Waku)                                 | What has an address        | `src/app` and `src/router.ts` |

- `index.ts` never holds or re-exports code, not even a constant. A type import then never pulls in a domain.
  A domain without public types has no `index.ts`.
- What others may do with a domain is an action. `actions/` never passes on a query from `models/`: nobody would check who is asking.
- A schema that two domains need is written once, in the domain it describes, and listed in its `schemas/index.ts`. Never
  copy it: the two copies drift apart, and `archkit verify` reports one name in two domains. If they mean different things,
  name them differently. Every folder that may use schemas may import it from there.
- Export from a public file only what somebody already uses. fallow reports the rest.

## Depending on another domain

Domains can't see each other until you say so. Add one line to `boundaries.rules` in `.fallowrc.json`:

```json
{ "from": "domains/user", "allow": ["shared", "testing", "domains/session"] }
```

Keep the `"from": "domains"` line that is already there. Without it, every domain you didn't list may import
everything, with no warning.

In a monorepo, an app never imports from another app, neither by path nor by package name. Schemas and error codes that
both need are in `packages/contracts`, and code that both need is in a library, which says where it runs.
`libraries.md` has the rules for one.

Neither files nor packages may import each other in a circle. Move what both need into a third one, or pass it in as an
argument.

Before adding a line, ask whether the dependency is real. Often one of these is better:

- The app (`src/app`) can combine two domains, so that neither knows the other.
- Two domains that need each other are usually one domain, or both need a third.
- A type import also needs the line. If it's one field, pass a `string` or `{ id }` instead of the whole type.

## New domain or not?

A domain is a thing the business talks about (`user`, `invoice`, `session`), in camelCase and singular. Not a screen
(`dashboard`), and not a technique (`api`, `common`). When unsure, start inside the existing domain: splitting later is
easy, because the folders are the same.

## Shared folders

`src/lib` (wrappers around libraries), `src/utils` (small pure functions), `src/types`, `src/db`, `src/testing`. They
never import from a domain. Move code there when a second domain needs it and it knows nothing about any domain.

In a backend, `src/lib` is also the only place that calls another service, even when one domain needs it: a client per service, with
a time limit and a schema for each answer.

## Files: one topic each, and as few as that takes

Split code by what it is about in the business, not by counting exports. Somebody who changes a rule should find all of it in
one file, and nothing else in there.

- **Start with one file.** Add a second one when there is a second topic, or when the first would pass 300 lines. A folder
  with a file per function, constant or type is harder to read than one file with all of them.
- **Constants** go in `src/domains/<domain>/constants.ts`. Only when some of them need a file of their own does it become a
  folder: `constants/errors.ts` for the domain's errors, a file per business topic, such as `aaveActions.ts` with its pinned
  addresses or `aaveMarket.ts`, and the rest in `constants/index.ts`, which also passes on what others use.
- **Utils, schemas, hooks, api, models, state and types** follow the same rule: `utils/price.ts` holds everything about prices.
  Two types that say the same are one type.
- **An action, a component, a feature and a route** are each a thing of their own, so each has its own file or folder, named
  after the one value it exports. Code that two or more routes share sits beside their folders, such as
  `routes/forwardRoute.ts`. Code of one route goes into that route's folder.
- **Only `routes/` knows Hono.** Code in `utils/` or `actions/` that takes a `Context` or builds a route has to be handed its
  action to get around the layers. An action takes plain values. Schemas may take `z` from `@hono/zod-openapi`.
- **Constants of tests** that several folders need go together in `src/testing/constants.ts`.

`archkit verify` reports a constants folder with one file, a file for one small constant, errors outside `errors.ts`, a `types/`
full of tiny files, and any other folder by topic with six or more files that hold one small thing each. It also reports code
that two files repeat, and a sentence of 40 characters or more that three files write out. Whether a split
follows the business is for you and the reviewer.

## A folder's `index.ts` is its door

- Every folder of helpers has an `index.ts` that names what is for use outside it: `utils/`, `hooks/`, `constants/` and
  `config/`, in a domain or in `src/`, and each folder of `src/lib/`. Other folders may have one.
- Where there is one, everybody outside the folder imports from it and from no other file, tests and types included. What it
  leaves out is a detail that can change freely: don't add a line only to reach it, ask first whether it is meant for others.
- Files inside the folder, and the folder's own `__tests__`, import each other directly. Through the `index.ts` they would
  import themselves. A folder that may have no `__tests__`, such as `components/Card/`, is tested from the nearest one above
  it, `components/__tests__/`, which may import its files too.
- An `index.ts` that a generator writes is no door: import the generated file that has what you need.
- It names what it passes on, and only from its own folder: `export { matchKey } from './matchKey.ts'`. `export *` hides it.
- `actions/index.ts`, `features/index.ts`, `routes/index.ts` and `schemas/index.ts` are for the app and other domains. Inside
  the domain, import the action's or schema's own file.

## Names

- An action, a component, a feature or a route exports one value, named after its file or folder: `UserCard.tsx` exports
  `UserCard`, `routes/getUserRoute/index.ts` exports `getUserRoute`. Any other file is named after its topic. No default
  exports.
- Parts of a value hang on it instead of being exported beside it: `MyList.Item = Item`, or in `MyList/index.ts`
  `export const MyList = Object.assign(List, { Item })`.
- Types may be exported beside the value, but only when somebody needs them: the props of a component, the type of a
  schema. fallow reports exported types nobody imports. Prefer `ComponentProps<typeof MyList>` where the type is used.
- In a Waku app, `pages/DraftPage/` exports `DraftPage`, and `serverFunctions/changeDraftFunction/` exports `changeDraftFunction`: the action
  behind it is called `changeDraft`.
- `React.lazy` needs a default: `lazy(() => import('./Reports.tsx').then(module => ({ default: module.Reports })))`.
- Feature and page folders are PascalCase, all others camelCase. Not `coverage`, `dist` or `drizzle`: tools skip folders with those names.
- Code in `src` is `.ts` or `.tsx`. The checks read nothing else.
- A file has at most 300 lines. Split by idea, not by line count: `helpers2.ts` is worse than a long file.
