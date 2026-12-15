---
name: hono-architecture
description: How backend code is structured in projects with Hono, Drizzle and Zod that use archkit. Covers domains, routes, actions, models, permissions, transactions, errors, logging and tests. Use it before writing, moving, planning or reviewing any backend code in a project that has an archkit.json with kind "backend" (or a monorepo with one), even for a small change such as one endpoint, one query or one bug fix. Also use it to start a new Hono API, backend or server with this architecture.
---

# Backend architecture with Hono

Scripts check whatever a script can check, so you don't need to remember every rule. Your part is what they can't see:
good names, the right unions, who may do what, and tests that mean something.

## How to work

1. **Look first.** Read `archkit.json` and the domain you are about to change. In a project without `archkit.json`, ask
   before applying this structure. For a new project:
   `node <checkout of archkit>/packages/checks/dist/cli.js init backend` (`--runtime workers` for Cloudflare). Ask where the
   checkout is if you don't know. Don't install `archkit` from npm: it isn't published, so a package there is somebody else's.
2. **Decide the shape before the code:** which domain owns it, which states its data has, which errors can happen, and who
   may do it. If the request doesn't say who may do it, ask: a wrong guess is a security hole.
3. **New domain?** `yarn archkit new-domain <name>` creates one that works, with tests. Change that instead of starting
   from nothing.
4. **Write it,** from the inside out: schema → model → action → route, with its tests.
5. **Run `yarn archkit verify --fast`** after each piece, and **`yarn archkit verify`** before you say it's done. Fix the code,
   never the check.
6. **Report** what was checked, and which checks were skipped.

## A domain

```
src/domains/user/
  index.ts      types of the domain, nothing else
  routes/       one folder per endpoint, each with __tests__; index.ts joins them into userRoutes
  actions/      what the system can do: disableUser, changeEmail; index.ts exports what other domains use
  models/       tables and queries: userTable, findUser, saveUser
  schemas/      Zod schemas
  constants/    userError and other fixed values
  utils/        pure functions
  types/        types that only this domain sees
```

Imports go one way: `routes → actions → models → schemas → constants`. Make only the folders you need.

| Folder    | Knows about                                      | Doesn't know about     |
| --------- | ------------------------------------------------ | ---------------------- |
| `routes`  | HTTP: parse the request, call one action, answer | Rules, queries         |
| `actions` | Rules, permissions, transactions                 | HTTP, SQL              |
| `models`  | Drizzle: one query per function                  | Who is asking, and why |

A route that has an `if` about the business is doing the work of an action.

## Actions

Every action has the same shape:

```ts
export async function changeEmail(actor: Actor, { db }: Services, { id, email }: Input): Promise<User> {
	if (!mayManageUser(actor, id)) throw commonError('FORBIDDEN')
	return db.transaction(async tx => {
		const user = await lockUser(tx, id)
		if (user === null) throw userError('USER_NOT_FOUND')
		// ...
	})
}
```

- **Permission comes first,** before anything is read. `actor` is a union of `user`, `admin` and `system` (jobs).
  Middleware only finds out who is calling. This way jobs and other actions can't go around the check.
- **Reading before changing?** Do both in one transaction and lock the row (`.for('update')`). Otherwise two requests at
  the same time undo each other's work.
- **Return the domain's type,** not a database row: models parse rows with the domain's schema.
- Calling another domain's action passes on the same `actor`, and `{ ...services, db: tx }` inside a transaction.
  If that action is only for the system, and yours has already checked the person, call it as
  `{ kind: 'system', job: 'sendInvoice' }` with a comment saying so.

## Read when you need it

| Question                                                | File                                                                    |
| ------------------------------------------------------- | ----------------------------------------------------------------------- |
| Unions, booleans, `notReachable`, where a type goes     | `${CLAUDE_PLUGIN_ROOT}/rules/types.md`                                  |
| Using another domain, new domain or not, names          | `${CLAUDE_PLUGIN_ROOT}/rules/boundaries.md`                             |
| Error codes and HTTP statuses                           | `${CLAUDE_PLUGIN_ROOT}/rules/errors.md`                                 |
| Outside data, shared contracts, environment             | `${CLAUDE_PLUGIN_ROOT}/rules/validation.md`                             |
| What to test, which kind, where                         | `${CLAUDE_PLUGIN_ROOT}/rules/tests.md`                                  |
| Commands, skipped checks, suppressions, generated files | `${CLAUDE_PLUGIN_ROOT}/rules/tooling.md`                                |
| Tables, migrations, transactions, jobs, side effects    | `${CLAUDE_PLUGIN_ROOT}/skills/hono-architecture/references/database.md` |
| Signing in, requests, logging, Node and Workers         | `${CLAUDE_PLUGIN_ROOT}/skills/hono-architecture/references/app.md`      |

A complete example that passes every check is in `${CLAUDE_PLUGIN_ROOT}/examples/backend/src/domains/`. `user` has three
endpoints, permissions and states, `session` is used by `user`, and `job` is the outbox. Copy its style.

## What no script will tell you

Go through these before you finish:

- Could any boolean or optional field you added be a union?
- Does each action decide who may call it, and does a test prove that somebody else can't?
- Is an email or an outside call made inside a transaction? It can't be rolled back: see `database.md`.
- Did a schema read all data from outside? The script finds the usual ways around it, not every one.
- Does each error code say what happened, in the caller's words?
- Would each test fail if the behaviour broke?
- Is there a name that only makes sense to somebody who knows the code?
