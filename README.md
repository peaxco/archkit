# archkit

An architecture for Hono backends and React frontends that an AI can follow, because scripts check it.

Each rule lives in the cheapest place that can enforce it: the type system first, then a tool or a script. What is left for
the AI is judgement: names, unions, permissions, and whether a test is worth having.

## What's in it

| Part                        | What it is                                                                 |
| --------------------------- | -------------------------------------------------------------------------- |
| `skills/hono-architecture`  | How to build a backend: domains, routes, actions, models, transactions     |
| `skills/react-architecture` | How to build a frontend: features, data, forms, state                      |
| `skills/test-reviewer`      | Gives each test a verdict: keep, fix, split or delete                      |
| `rules/`                    | What the skills share: types, errors, validation, tests, boundaries, tools |
| `hooks/`                    | Runs the fast checks when Claude stops, if files changed                   |
| `packages/checks`           | The `archkit` command, its configs and the project templates               |
| `examples/`                 | A backend and a frontend that pass every check, for the skills to point at |
| `evals/`                    | Test cases for the skills                                                  |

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

## Start a project

Pick a shape:

| Flags                                  | You get                                                   |
| -------------------------------------- | --------------------------------------------------------- |
| `--backend`                            | One Hono service                                          |
| `--frontend`                           | One React app                                             |
| `--monorepo --backend --frontend`      | `apps/api`, `apps/web`, and `packages/contracts` for both |
| `--monorepo --backend` or `--frontend` | One app, with `packages/contracts` for its clients        |
| `--runtime node\|cloudflare\|vercel`   | Where a backend runs. `node` is the default               |
| `--database`                           | Postgres with Drizzle, migrations and PGlite tests        |
| `--name <kebab-case>`                  | The project's name. The folder's name is the default      |

Without `--database`, a backend keeps no state and nothing in the project mentions Drizzle or Postgres.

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

| Command               | What it does                                                             |
| --------------------- | ------------------------------------------------------------------------ |
| `verify`              | Every check. Run it before you say that something is done                |
| `verify --fast`       | Leaves out tests, browsers and mutation testing. The commit hook runs it |
| `verify --json`       | The same report, as JSON                                                 |
| `test-facts [--fast]` | Lists every test, and where to look in a review                          |
| `test-verdicts`       | Adds up a review: one `<verdict> <file>:<line>` per line on stdin        |

`test-facts` and `test-verdicts` run inside one app. In a monorepo, run them there as `yarn run -T archkit`, because
archkit is installed at the root.

## What `verify` checks

| Area      | `--fast`                                                                  | The full run adds                                                              |
| --------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Setup     | Node, Yarn, configs, gates, `.env.example`, workspaces                    |                                                                                |
| Structure | Folders, file names, where tests live, code without tests                 |                                                                                |
| Layers    | Who imports whom, queries outside models, requests outside `src/lib/http` |                                                                                |
| Tools     | TypeScript, Biome, Prettier, fallow, sherif in a monorepo, staged secrets | Unit tests, mutation testing, fallow's audit of the branch, secrets in history |
| Backend   |                                                                           | Migrations (drizzle-kit and squawk), regenerated files                         |
| Frontend  |                                                                           | End-to-end tests, screenshots, bundle size                                     |

A check that can't run is reported as **skipped**, never as passed. In CI, a skip because a tool is missing or git has
no commit to compare with counts as a failure.

## Deploying a backend to Vercel

```bash
npx -y -p @peax/archkit archkit init --backend --runtime vercel --name my-api
```

- `yarn build` bundles `src/server.ts` into `dist/`, and `vercel.json` serves it as a Hono app. Vercel compiles no
  TypeScript of its own.
- In a monorepo, set the Vercel project's Root Directory to `apps/api`.
- To serve it locally: `vercel login` and `vercel link` once, then `yarn build && yarn vercel dev`.

## Working on archkit

| Command                | What it does                                                           |
| ---------------------- | ---------------------------------------------------------------------- |
| `yarn test`            | Unit tests, in seconds                                                 |
| `yarn test:acceptance` | Generates real projects, then breaks them on purpose. Over ten minutes |
| `yarn lint`            | Biome and Prettier                                                     |
| `yarn typecheck`       | TypeScript                                                             |
| `yarn fallow`          | Unused code, duplication and complexity                                |
| `yarn build`           | Builds `packages/checks/dist`, which `init` and every project run      |

Adding a rule? Add a project that breaks it to `packages/checks/acceptance/support/*Cases.ts`, so acceptance proves that
the rule catches it.

### Releasing

The package is `@peax/archkit` in `packages/checks`. To release it:

1. Raise `version` in `packages/checks/package.json`, and run `yarn test:acceptance` once.
2. Merge it to `main`.

`.github/workflows/publish.yml` then checks the code, publishes the version if npm doesn't have it yet, with
provenance, and tags it `v<version>`. It needs no token: on npmjs.com, the package's trusted publisher is GitHub Actions,
`peaxco/archkit`, `publish.yml`, environment `CI`, with `npm publish` allowed.

A project made from a checkout depends on it through `portal:`. One made with `npx` depends on the published version.

## License

[Apache 2.0](LICENSE)
