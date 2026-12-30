# archkit

An architecture for Hono backends, React frontends and Waku apps that an AI can follow, because scripts check it.

Each rule lives in the cheapest place that can enforce it: the type system first, then a tool or a script. What is left for
the AI is judgement: names, unions, permissions, and whether a test is worth having.

## What's in it

| Part                                | What it is                                                                   |
| ----------------------------------- | ---------------------------------------------------------------------------- |
| `skills/archkit-hono-architecture`  | How to build a backend: domains, routes, actions, models, transactions       |
| `skills/archkit-react-architecture` | How to build a frontend: features, data, forms, state                        |
| `skills/archkit-waku-architecture`  | How to build an app with both sides: pages, server functions, other services |
| `skills/archkit-test-reviewer`      | Gives each test a verdict: keep, fix, split or delete                        |
| `skills/archkit-code-review`        | Reviews a change: checks and fallow first, then what no script sees          |
| `rules/`                            | What the skills share: types, errors, validation, tests, boundaries, tools   |
| `hooks/`                            | Runs the fast checks when Claude stops, if files changed                     |
| `packages/checks`                   | The `archkit` command, its configs and the project templates                 |
| `examples/`                         | A backend, a frontend, a Waku app and a library that pass every check        |
| `evals/`                            | Test cases for the skills, run with `yarn evals` (see `evals/README.md`)     |
| `docs/decisions/`                   | Why archkit chose its tools and rules                                        |
| `packages/checks/CHANGELOG.md`      | What each release changed                                                    |

You install two things:

- **The Claude plugin `archkit-skills`**, once per machine: the skills and the hook.
- **The npm package `@peax/archkit`**, in each project as a dev dependency: the `archkit` command. `archkit init` adds
  it.

## Setup

You need:

- Node 24.15 or newer. A backend on Vercel stays on Node 24
- Docker, for screenshot tests
- gitleaks, for the secret scan: `brew install gitleaks`

Without Docker or gitleaks, those checks are skipped on your machine. CI needs them.

Until `@peax/archkit` is on npm, build it from this folder:

```bash
yarn install && yarn build
```

Then add the skills and the hook to Claude Code:

```bash
claude plugin marketplace add <path to this folder>
claude plugin install archkit-skills@archkit
```

Agents that don't load plugins read a project's own `.claude/skills`. For them, copy the skills of the installed
archkit into the project, at the root of the repository:

```bash
yarn archkit skills
```

It copies the architecture skill of each app (Hono, React, Waku, or several in a monorepo), the test reviewer and the code
reviewer, with the rules they link to in `.claude/archkit`. Links point at the copies, and examples at this version's
tag on GitHub. Run it again after an upgrade: `verify` says when the copies are from another version. Copies with the
old names, without `archkit-` (`hono-architecture`, `test-reviewer`), are left: delete those once.

## Start a project

Pick a shape:

| Flags                                  | You get                                                                   |
| -------------------------------------- | ------------------------------------------------------------------------- |
| `--backend`                            | One Hono service                                                          |
| `--frontend`                           | One React app                                                             |
| `--waku`                               | One Waku app on Cloudflare: pages, server functions and API routes in one |
| `--monorepo --backend --frontend`      | `apps/api`, `apps/web`, and `packages/contracts` for both                 |
| `--monorepo --backend` or `--frontend` | One app, with `packages/contracts` for its clients                        |
| `--library --runs-in <place>`          | A package that others use. `<place>` is `anywhere`, `server` or `browser` |
| `--runtime node\|cloudflare\|vercel`   | Where a backend runs. `node` is the default                               |
| `--database`                           | Postgres with Drizzle, migrations and PGlite tests                        |
| `--name <kebab-case>`                  | The project's name. The folder's name is the default                      |

Without `--database`, a backend or a Waku app keeps no state and nothing in the project mentions Drizzle or Postgres.

Then, in an empty folder (`init` never replaces a file):

```bash
npx -y -p @peax/archkit archkit init --backend    # from a checkout: node <path>/packages/checks/dist/cli.js init
git init -b main && yarn install
git add -A && git commit --no-verify -m "chore(repo): start"
git switch -c feat/first-feature
yarn archkit verify
```

Use npx, not `yarn dlx`: Yarn refuses a release younger than a day, and Yarn 4.14, which Corepack runs outside a
project, can't install TypeScript 7.

After that:

- **Commits** need a scope, such as `feat(user): add sign-up`. The hooks refuse commits and pushes on `main`; only the
  first commit above skips them.
- **A push** builds the project first, so a frontend needs its `.env`: copy `.env.example`.
- **VS Code**: install the recommended Biome and Prettier extensions, and reload the window after the first
  `yarn install`. Until then, the extensions use a global Biome and TypeScript and show errors the project doesn't have.
- **A library** in a monorepo: run `yarn archkit init --library --runs-in anywhere --name <name>` at its root. It writes
  `packages/<name>`, and for one that runs in a `browser` what Storybook needs in `biome.json`. Then run `yarn install`, and
  add the library to each app that uses it.
- **A Waku app** in a monorepo: `init` starts one only in a repository of its own, so add it by hand, with an `archkit.json` like
  `{ "kind": "waku", "runtime": "cloudflare", "database": false }`. Then run sync, see [Upgrading](#upgrading): at the root, or
  in the app when `init` didn't make the monorepo. Waku works with Hono 4 only. Beside a backend with Hono 5, tell sherif in the
  root's `package.json`: `"sherif": { "ignoreDependency": ["hono"] }`.
- **New domains** are written by hand, or by Claude with the skills. `verify` checks each one.

## What a project gets

**Its configs, in full.** `tsconfig.json`, `biome.json` (with its plugins in `biome-plugins/`), `.fallowrc.json`,
`.prettierrc.json` and `commitlint.config.mjs` extend nothing from archkit, so every setting can be read where it applies.

- They hold only what the project's apps use: a backend's configs say nothing about React, a frontend's nothing about
  Hono.
- A project may add rules, but not drop or loosen archkit's. `verify` names any missing setting and the value to write,
  also after an archkit update.

**Gates that run the checks without being asked:**

| When            | What runs                                                   |
| --------------- | ----------------------------------------------------------- |
| Commit          | Biome and Prettier on staged files, `archkit verify --fast` |
| Commit message  | commitlint                                                  |
| Push            | A build of every workspace                                  |
| Checkout, merge | A reminder to run `yarn install` when `yarn.lock` changed   |
| CI              | `archkit verify --ci`, from `.github/workflows/verify.yml`  |

`verify` also checks that the commit hooks and CI are still in place.

## Commands

Run them as `yarn archkit <command>`. In a monorepo, run `verify` at the root: it checks every workspace.

| Command                      | What it does                                                                                  |
| ---------------------------- | --------------------------------------------------------------------------------------------- |
| `verify`                     | Every check. Run it before you say that something is done                                     |
| `verify --fast`              | Leaves out tests, browsers and mutation testing. The commit hook runs it                      |
| `verify --json`              | The same report, as JSON                                                                      |
| `verify --only <checks>`     | Only these checks, such as `--only layers,types`, fast or not                                 |
| `verify --fast --if-changed` | Nothing to do when no file changed since the fast checks last passed. The Claude hook runs it |
| `test-facts [--fast]`        | Lists every test, and where to look in a review                                               |
| `test-verdicts`              | Adds up a review: one `<verdict> <file>:<line>` per line on stdin                             |
| `sync [--check]`             | Brings archkit's configs, plugins and tool versions up to the installed archkit               |
| `skills [--check]`           | Copies archkit's skills into `.claude`, for agents that load no plugins                       |

`test-facts` and `test-verdicts` run inside one app. In a monorepo, run them there as `yarn run -T archkit`, because
archkit is installed at the root.

## What `verify` checks

| Area           | `--fast`                                                                                                                                                                                                                   | The full run adds                                                                                                                                                                                                                        |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Setup          | Node, Yarn, configs, gates, `.env.example`, `CODEOWNERS`, workspaces, Cloudflare queues                                                                                                                                    |                                                                                                                                                                                                                                          |
| Structure      | Folders and their `index.ts`, files by topic, repeated code, error codes with two statuses, where tests live, code without tests, tests that can't fail                                                                    |                                                                                                                                                                                                                                          |
| Layers         | Who imports whom, and through which `index.ts`, queries outside models, work that goes around its transaction, requests outside `src/lib/http` (in a backend, `src/lib`), server code that a Waku app sends to the browser |                                                                                                                                                                                                                                          |
| Packages       | What a dependency replaces, for those named in `rulesFrom`                                                                                                                                                                 |                                                                                                                                                                                                                                          |
| Tools          | TypeScript, Biome, Prettier, fallow (with code no test imports), sherif in a monorepo, staged secrets                                                                                                                      | Unit tests, mutation testing (with changed functions that no test runs, and permission checks that no test sees refuse), fallow's audit of the branch, new security candidates, complexity against measured coverage, secrets in history |
| Backend        |                                                                                                                                                                                                                            | Migrations (drizzle-kit and squawk), regenerated files                                                                                                                                                                                   |
| Frontend, Waku |                                                                                                                                                                                                                            | End-to-end tests (in a library too), screenshots, bundle size                                                                                                                                                                            |

fallow's audit fails a change that removes, skips or empties a test, or that makes code over a complexity limit more
complex still; the setup check already refuses a rule or a threshold turned down. A suppression of one line with a reason
is allowed, a security candidate found safe included, but not `fallow-ignore-file`: it would also hide what the file gains
later. Any fallow run fails on a file it can't parse. Suppressions are for those third-party tools only: archkit's own
rules and configs can't be turned off.

A check that can't run is reported as **skipped**, never as passed. In CI, a skip because a tool is missing or git has
no commit to compare with counts as a failure. A tool that runs too long is stopped and reported as **timed out**: five
minutes for the checks a commit waits for, fifteen for the others.

Each check says how long it took, and the last line adds up the run, such as `1 failed, 14 passed in 23.4s`. On your
machine, a skip that would fail in CI says `(fails in CI)`. Each finding names its rule, such as `setup/gate-missing` or
`layers/dynamic-import-path`.

`--json` prints `{ "schemaVersion": 1, "archkit", "stage", "durationMs", "projects": [...] }`, with each project's
results, findings and the time each check took. A change that breaks readers of it raises `schemaVersion`.

`verify` exits with:

| Code | Meaning                                                                          |
| ---- | -------------------------------------------------------------------------------- |
| 0    | Everything passed                                                                |
| 1    | Something failed: the report says what                                           |
| 2    | The project can't be read, such as an invalid `archkit.json`, or Node is too old |
| 3    | A check crashed. That is a bug in archkit: the other checks still report         |

When Claude stops after changing files, the plugin's hook runs `verify --fast --if-changed`. Findings send Claude back
to fix them, once; if the checks still fail after that, you are told. A config archkit can't read, or a crash, is told
to you and not to Claude. A project on an archkit older than the plugin is checked without `--if-changed`. The hook
finds a Node that is new enough in nvm, fnm, mise, asdf, Volta or Homebrew when Claude's own is older.

### Rules from your own packages

A team often has a package that apps should use instead of a library, such as one that sends every email. The package says so
in `archkit.rules.json`, and an app takes its rules in `archkit.json`:

```json
{ "kind": "frontend", "rulesFrom": ["@acme/browser"] }
```

`verify` then fails on an import of what the package replaces, and names the export to use. The rules are data: archkit runs no
code of the package, and a package can't loosen archkit's own rules. Still, name only packages you trust, because an agent
reads what they say in the findings. `rules/libraries.md` shows how to write the file.

## Upgrading

Raise `@peax/archkit` (`yarn up @peax/archkit`), then run sync at the root of the repository:

```bash
yarn archkit sync --check   # what would change
yarn archkit sync
yarn install && yarn archkit verify
```

sync writes what `init` would write today, as far as archkit owns it:

| Files                                                          | What sync does                                                                                                    |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `biome-plugins/*`, `.prettierrc.json`, `commitlint.config.mjs` | Replaces them with archkit's                                                                                      |
| `biome.json`, `.fallowrc.json`, every `tsconfig.json`          | Puts archkit's settings back. Settings the project added stay. A file with comments is kept, with a diff to apply |
| `.gitignore`, `.prettierignore`                                | Adds archkit's lines that are missing                                                                             |
| `package.json`                                                 | Raises a tool below the version archkit was tested with                                                           |
| `.husky/*`, `.github/workflows/verify.yml`                     | Adds them when missing. Shows how a changed one differs from archkit's, and replaces it only with `--overwrite`   |

A `tsconfig.json` with its own `module` or `moduleResolution` keeps both: which are right depends on what builds the app.
A library's `lib` stays too, when `setup` accepts it.

It never touches `src/`. A finding that sync fixes says so.

### One package at a time

A monorepo that `init` didn't make can move to archkit one library or Waku app at a time. Its root `archkit.json` has the kind `monorepo`
and lists the other workspaces under `unchecked`, and archkit is installed only at the root. sync refuses to run at such a
root. Run it in each library and each Waku app instead:

```bash
cd packages/pricing && yarn run -T archkit sync
```

It updates that package's `.fallowrc.json` and `tsconfig.json`, as in the table above, and raises the tools that archkit runs
there: `fallow`, `typescript`, `vite` and `vitest`. It writes nothing outside that folder. The package keeps its name, scripts,
`exports`, own settings and the versions of its other dependencies, such as `waku` and `react`, which the whole monorepo shares.

In a Waku app, sync also adds a `.gitignore` for what builds and browser tests leave behind, unless the root's ignores it already.
Biome runs only at the root: `yarn archkit verify` there says which settings its `biome.json` lacks.

## Deploying a backend to Vercel

```bash
npx -y -p @peax/archkit archkit init --backend --runtime vercel --name my-api
```

- `yarn build` bundles `src/server.ts` into `dist/`, and `vercel.json` serves it as a Hono app. Vercel compiles no
  TypeScript of its own.
- In a monorepo, set the Vercel project's Root Directory to `apps/api`.
- To serve it locally: `vercel login` and `vercel link` once, then `yarn build && yarn vercel dev`.

## Working on archkit

| Command                      | What it does                                                           |
| ---------------------------- | ---------------------------------------------------------------------- |
| `yarn test`                  | Unit tests, in seconds                                                 |
| `yarn test:acceptance`       | Generates real projects, then breaks them on purpose. Over ten minutes |
| `yarn test:acceptance:quick` | The examples and each eval's project at the fast stage. A few minutes  |
| `yarn lint`                  | Biome and Prettier                                                     |
| `yarn typecheck`             | TypeScript                                                             |
| `yarn fallow`                | Unused code, duplication and complexity                                |
| `yarn build`                 | Builds `packages/checks/dist`, which `init` and every project run      |

Adding a rule? Add a project that breaks it to `packages/checks/acceptance/support/*Cases.ts`, so acceptance proves that
the rule catches it.

CI runs on every pull request: `ci.yml` the quick checks, `fixtures.yml` the quick acceptance when examples, evals,
templates or checks changed. The whole acceptance suite runs each night, and on a pull request labelled `acceptance`.

### Releasing

The package is `@peax/archkit` in `packages/checks`. To release it:

1. Raise `version` in `packages/checks/package.json` and in `.claude-plugin/plugin.json`: the skills and the package
   are released together, and a test fails when the two differ.
2. Run `yarn test:acceptance` once, or label the pull request `acceptance`.
3. Merge it to `main`.

`.github/workflows/publish.yml` then checks the code, packs it, runs the acceptance tests, publishes the tarball if npm
doesn't have the version yet, with provenance, and tags it `v<version>`. The job that publishes installs and builds
nothing, because every package it installed could publish too. It needs no token: on npmjs.com, the package's trusted
publisher is GitHub Actions, `peaxco/archkit`, `publish.yml`, environment `CI`, with `npm publish` allowed. To see what a
release would contain, run `yarn workspace @peax/archkit pack:npm --dry-run`.

A project made from a checkout depends on it through `portal:`. One made with `npx` depends on the published version.
Yarn can't link a checkout when the project's TypeScript is another version than the one archkit pins ("Cannot link
@peax/archkit"). Then run `sh <path to this folder>/packages/checks/scripts/usePacked.sh` in the project, after
`git init`: it installs archkit as npm would deliver it, as the acceptance tests do.

## License

[Apache 2.0](LICENSE)
