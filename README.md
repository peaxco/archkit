# archkit

An architecture for Hono backends and React frontends that an AI can follow, because scripts check it.

Each rule belongs to the cheapest thing that can check it: the type system first, then a tool or a script. AI is left with what
needs judgement, such as names, unions, permissions and whether a test is worth having.

## What's in it

| Part                        | What it does                                                        |
| --------------------------- | ------------------------------------------------------------------- |
| `skills/hono-architecture`  | How to build a backend: domains, actions, permissions, transactions |
| `skills/react-architecture` | How to build a frontend: features, data, forms, state               |
| `skills/test-reviewer`      | Gives each test a verdict: keep, fix, split or delete               |
| `rules/`                    | What the skills share: types, errors, validation, tests, boundaries |
| `hooks/`                    | Runs the fast checks when Claude stops. Silent in other projects    |
| `packages/checks`           | The `archkit` command, the configs and the templates                |
| `examples/`                 | A backend and a frontend that pass every check                      |

There are two things to install. The Claude plugin `archkit-skills` has the skills and the hook, once on your machine. The npm package
`archkit` has the command, the configs and the templates, as a dev dependency in each project. `archkit init` adds it.

## Setup

You need Node 24 or newer. For all checks to run locally you also need Docker (screenshots) and gitleaks (`brew install gitleaks`).

The package isn't published, so build it here first:

```bash
yarn install && yarn build
```

Add the skills and the hook to Claude Code:

```bash
claude plugin marketplace add <path to this folder>
claude plugin install archkit-skills@archkit
```

## Start a project

In an empty folder (`init` refuses to replace a file that is already there):

```bash
node <path to this folder>/packages/checks/dist/cli.js init backend   # or frontend, monorepo
git init -b main && yarn install
yarn archkit new-domain user
yarn archkit verify
```

Add `--runtime workers` for a backend on Cloudflare Workers.

## Commands

| Command                          | What it does                                                                                             |
| -------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `yarn archkit verify`            | Every check. `--fast` leaves out tests, browsers and mutation testing                                    |
| `yarn archkit setup`             | Versions, required settings, packages we don't use, `.env.example`                                       |
| `yarn archkit structure`         | Folders, file names, where tests are, what has no test                                                   |
| `yarn archkit layers`            | Who imports whom, public files, actions with an `actor`; SQL, requests and unchecked data, found by type |
| `yarn archkit generated`         | Regenerates files and compares. Merged migrations may not change                                         |
| `yarn archkit test-facts`        | Where to look when reviewing tests                                                                       |
| `yarn archkit test-verdicts`     | Adds up the verdicts of a review                                                                         |
| `yarn archkit visual --update`   | Accepts new screenshots                                                                                  |
| `yarn archkit new-domain <name>` | Creates a domain that works, with tests                                                                  |

A check that can't run is reported as skipped, never as passed. In CI that is a failure when a tool is missing, or when git has no
commit to compare with.

## Working on archkit

```bash
yarn test              # seconds
yarn test:acceptance   # over ten minutes: generates real projects, then breaks them on purpose
```

The files `acceptance/support/*Cases.ts` have one broken project for each rule. Add one there when you add a rule.
