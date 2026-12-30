# Tools and checks

`yarn archkit verify` runs everything. `--fast` leaves out tests, browsers and mutation testing: a second or two for a small
app, longer as it grows, because it reads every file. `--fast --if-changed` does nothing when no file changed since the fast
checks last passed. Each check says how long it took.

| Command                      | Use it when                                           |
| ---------------------------- | ----------------------------------------------------- |
| `yarn archkit verify --fast` | After each piece of work. The commit hook runs it too |
| `yarn archkit verify`        | Before you say that something is done                 |
| `yarn test:visual:update`    | A component was meant to look different               |
| `yarn format`                | Formatting and simple fixes                           |
| `yarn fallow explain <rule>` | A fallow finding isn't clear                          |

## Ask fallow before you guess

fallow knows the import graph, so it can answer questions about the code that reading only guesses at. These commands change
nothing. In a monorepo, run them inside the app. `<base>` is the branch this one starts from: `main`, or in a stack of
branches the one below.

| Before you                                   | Run                                                     | It tells you                                                  |
| -------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------- |
| Edit a file                                  | `yarn fallow guard <files>`                             | Its zone and which zones it may import                        |
| Change an export or a file others use        | `yarn fallow inspect --symbol <file>:<export>`          | Who uses it and what it uses. `--file <path>` for a file      |
| Work out how one module reaches another      | `yarn fallow trace --path <from> <to>`                  | The shortest import path, for a boundary or cycle finding     |
| Delete an export that fallow calls unused    | `yarn fallow dead-code --trace <file>:<export>`         | Why it counts as unused                                       |
| Remove a dependency that fallow calls unused | `yarn fallow dead-code --trace-dependency <name>`       | Why it counts as unused                                       |
| Replace or upgrade a library                 | `yarn fallow trace --dependency <name> --sites`         | Every place that uses it                                      |
| Fix a duplication finding                    | `yarn fallow dupes --trace <file>:<line>`               | Every copy, so you merge all of them and not one              |
| Look for a bug from a stack trace            | `yarn fallow trace-error <file>`, or the trace on stdin | Which frames are our code, and where they are defined         |
| Write the tests of a change                  | `yarn fallow mutation --plan --base <base>`             | Which changed lines mutation testing will break. Runs nothing |
| Look for code that no test reaches           | `yarn fallow health --coverage-gaps`                    | Files and exports that no test imports                        |

Never run `yarn fallow fix`: it deletes code that looks unused, and deleting is a decision for a person or a review.

## Starting a project

`npx -y -p @peax/archkit archkit init --backend` (or `--frontend`, or `--monorepo`). Use npx, not `yarn dlx`: Yarn refuses a
release younger than a day, and older Yarn can't install TypeScript 7. A package called just `archkit` is somebody else's.
After an upgrade of `@peax/archkit`, `yarn archkit sync` brings archkit's configs, plugins and tool versions up to it. In a
library or a Waku app of a monorepo, `yarn run -T archkit sync` does it for that one alone.

## Reviewing a change

Use the `archkit-code-review` skill. It starts with `yarn fallow review --base <base> --brief`,
`yarn fallow decision-surface --base <base>` and `yarn fallow security --base <base>`, and says how to read them.

## Reading the result

Each finding has a rule, a place and a fix. `ok` means that it ran and passed. `skipped` means that it did **not** run: tell
the person which checks were skipped and why, and don't call those verified.

## When a check is in the way

Fix the code, not the check. Lowering a rule, excluding a file, deleting a test or adding `as` hides the problem from the next
person too. `archkit verify` fails when `biome.json`, `.fallowrc.json` or `tsconfig.json` turns a shared rule down, changes its settings,
lacks one of archkit's settings or leaves out a file, and when a file has `@ts-nocheck`. The configs are written out in
full, never extended from archkit, so a missing setting is named with the value to write.

Sometimes a rule is wrong for one line. Then suppress that line, with the reason:
`// biome-ignore lint/suspicious/noConsole: Workers has no stdout`. A suppression without a reason fails, also
`// @ts-expect-error`. For a finding of fallow, write
`// fallow-ignore-next-line <rule> -- <reason>`. If the same one is needed twice, tell the person that the rule itself may be wrong.

## Security, coverage and weakened guards

- `security/<category>` is a place where outside data may reach SQL, HTML, a shell, a URL or a file path. If it can, check
  the data with a schema or escape it first. If it can't, suppress it as above, with the reason it is safe:
  `// fallow-ignore-next-line security-sink -- <reason>`.
- `fallow/untested-file` and `fallow/untested-export`: no test imports this code. Test the behaviour it is there for, or
  delete it. Startup files such as `src/server.ts` and `src/main.tsx`, `scripts/` and domains' error codes are exempt. A
  program of your own, such as a worker, goes in `entry`, and an override in `.fallowrc.json` sets `coverage-gaps` to
  `off` for that file only.
- `layers/only-tests-use-it` (a file) and `fallow/test-only-export` (one export): outside its file, only tests use this. If
  its own file uses it, drop `export` and test it through the function that does. If nothing does, delete it with its
  tests. In a folder's `index.ts`, the line is
  there only for a test: move the test into the folder. A new project's `src/lib` may wait for its first domain.
- `layers/only-tests-read-it`: a field of a domain's constants that tests read and no code does. Delete it, or use it.
- `layers/only-tests-pass-it`: an optional field of a function's argument that tests pass and the app never does. Delete it and
  replace the thing itself in the test, as the rules on tests say.
- `layers/outside-its-transaction`: inside a transaction, something still uses the connection from before it. Pass `tx`, or
  `{ ...services, db: tx }`. What must stay after a rollback, such as a count of failed tries, goes after the transaction.
- `layers/request-in-transaction`: another service is called inside a transaction. Call it after, or save a job inside.
- `structure/error-code-with-two-statuses`: one error code has two HTTP statuses. Give both the same, or give one a name that says
  what is different.
- `layers/request-outside-lib`: a backend calls another service outside `src/lib`. Write a client there, make it in
  `src/app/createServices.ts`, and call it from the action.
- `setup/code-owners`: a line in `CODEOWNERS` that matches no file, so nobody is asked for a review. Write the new path.
- `setup/queue-without-dead-letters`: Cloudflare deletes a message of this queue for good after its last try. Name a second queue in
  `dead_letter_queue`, with a consumer that logs an error. The second queue needs no third.
- `packageRules/<package>/<rule>`: a package that `rulesFrom` in `archkit.json` names has a replacement for this import. Use what
  the fix names. If it can't do what you need, tell the person: the package is the place to add it. Don't take the package off
  the list.
- `layers/untyped-package`: see "Not used" in the rules on types. It is the package's mistake, so tell the person.
- `mutation/never-run`: no test runs what changed in this function. Test the behaviour it is there for, or delete it. A
  function that does nothing but throw or reject needs no test.
- `coverage/crap`: a complex function that the unit tests barely run, measured in the run of the `tests` check. Code that no
  unit test loads counts as not run. Test its branches, or split it. `yarn fallow` alone guesses this score from the imports,
  so what it says about CRAP can differ. `verify` decides.
- Both leave out a library's stories, and its files that only `.e2e.ts` tests or stories import, as nothing measures what those
  run. Public code that Storybook's preview runs around every story counts as run by them. Test the decisions in such a file in
  a unit test where you can: put them in a file that needs no browser. They also leave out the settings of tools: `.storybook/`,
  and `*.config.*` and `vitest.setup.*` at the top of a project.
- fallow's audit fails a change that removes or skips a test, or makes code over a complexity limit more complex. Undo
  that part of the change: these guard the next person too. A new suppression is only a warning, so that a review reads
  its reason. Never `fallow-ignore-file`: verify refuses it, because it also hides what the file gains later.

## Generated files

Exempt from the rules only in `generated/`, `*.gen.ts` and the migrations folder. Anything else needs a line with a reason
under `extraGenerated` in `archkit.json`, and the same path in `files.includes` of `biome.json` (with `!` in front) and in
`ignorePatterns` of `.fallowrc.json`. In a monorepo `biome.json` is at the root, so its path starts with the app's folder. They are committed, never edited by hand, and compared by `archkit verify`.

## Fixed choices

Yarn with `node_modules` (workspaces for a monorepo), Node 24 or newer, Biome for code, Prettier only for Markdown and YAML,
commitlint, Vitest, fast-check, Playwright, Zod 4, pino. Ask before adding a library that overlaps with one of these.

## Monorepo

Each app and package has its own `archkit.json`. `archkit verify` reports a workspace without one, because nothing would check it. If
it has another stack, list it under `unchecked` in the root `archkit.json`, with a reason.

## Another worktree

Run `yarn install` in each new git worktree. Until then no commit hook runs there, even if `yarn archkit` already works.
`archkit verify` reports it.

## Local requirements

Docker for screenshots, and `gitleaks` (`brew install gitleaks`). Without them those checks are skipped locally; in CI a missing
tool is a failure.

`gitleaks` reads every commit, also old ones, on branches, tags and remote branches: what can be pushed. Refs a tool keeps for
itself and never pushes, such as an orchestrator's checkpoints, are left out. A real secret in there must be replaced at its
provider: deleting the line doesn't help.
For a false alarm, add its fingerprint to `.gitleaksignore`, with a comment that says why.
