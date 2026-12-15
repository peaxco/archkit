# Tools and checks

`yarn archkit verify` runs everything. `--fast` leaves out tests, browsers and mutation testing, and takes seconds.

| Command                      | Use it when                                           |
| ---------------------------- | ----------------------------------------------------- |
| `yarn archkit verify --fast` | After each piece of work. The commit hook runs it too |
| `yarn archkit verify`        | Before you say that something is done                 |
| `yarn test:visual:update`    | A component was meant to look different               |
| `yarn format`                | Formatting and simple fixes                           |
| `yarn fallow explain <rule>` | A fallow finding isn't clear                          |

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

`gitleaks` reads every commit, also old ones. A real secret in there must be replaced at its provider: deleting the line doesn't help.
For a false alarm, add its fingerprint to `.gitleaksignore`, with a comment that says why.
