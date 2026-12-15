# Domains and their boundaries

Code is grouped by what it is about, not by what kind of code it is. Everything about users is in `src/domains/user`,
so a change to users touches one folder, and what a domain doesn't export can be changed freely.

## Three public files

| File                                              | Holds                      | Who may import it        |
| ------------------------------------------------- | -------------------------- | ------------------------ |
| `index.ts`                                        | Types of the domain, only  | Everyone                 |
| `actions/index.ts` (backend), `features/index.ts` | Code other domains may use | Domains that declared it |
| `routes/index.ts` (backend)                       | The Hono app of the domain | `src/app` only           |

- `index.ts` never holds or re-exports code, not even a constant. A type import then never pulls in a domain.
  A domain without public types has no `index.ts`.
- What others may do with a domain is an action. `actions/` never passes on a query from `models/`: nobody would check who is asking.
- Export from `actions/index.ts` or `features/index.ts` only what somebody already uses. fallow reports the rest.

## Depending on another domain

Domains can't see each other until you say so. Add one line to `boundaries.rules` in `.fallowrc.json`:

```json
{ "from": "domains/user", "allow": ["shared", "testing", "domains/session"] }
```

Keep the `"from": "domains"` line that is already there. Without it, every domain you didn't list may import
everything, with no warning.

In a monorepo, an app never imports from another app, neither by path nor by package name. What both need is in `packages/contracts`.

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

## Names

- A file exports one value, named after the file: `UserCard.tsx` exports `UserCard`, `notReachable.ts` exports
  `notReachable`. Letter case and `_` don't count, so `MAX_ATTEMPTS` fits `maxAttempts.ts`. No default exports.
- A folder's `index.ts` exports the value its folder is named after: `routes/getUserRoute/index.ts` exports `getUserRoute`.
  It may pass on that value from a file of its own folder, or build it there from parts. It names what it passes on:
  `export *` hides it.
- Parts of a value hang on it instead of being exported beside it: `MyList.Item = Item`, or in `MyList/index.ts`
  `export const MyList = Object.assign(List, { Item })`. Several constants become one object: `LIMITS`.
- Types may be exported beside the value, but only when somebody needs them: the props of a component, the type of a
  schema. fallow reports exported types nobody imports. Prefer `ComponentProps<typeof MyList>` where the type is used.
- The lists of a domain (`actions/index.ts`, `features/index.ts`, `routes/index.ts`) and `src/server.ts` export more, by
  design. `archkit verify` checks the rest.
- `React.lazy` needs a default: `lazy(() => import('./Reports.tsx').then(module => ({ default: module.Reports })))`.
- Feature folders are PascalCase, all others camelCase. Not `coverage`, `dist` or `drizzle`: tools skip folders with those names.
- Code in `src` is `.ts` or `.tsx`. The checks read nothing else.
- A file has at most 300 lines. Split by idea, not by line count: `helpers2.ts` is worse than a long file.
