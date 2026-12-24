# 0002 TypeScript 7

## Decision

Projects use TypeScript 7, the native compiler. archkit's type rules ask it through `typescript/sync`, and
`package.json` names one exact version.

## Why

- Type checking is part of `verify --fast`, which runs on every commit and every stop of the agent. The native compiler
  makes that a matter of a second for a small app.
- archkit's rules about values (unchecked input, globals, database access) ask the compiler what a thing is, so they hold
  under any name. That needs the compiler's API in-process.

## Cost

- The API still changes between minor versions: 7.1 renamed its paths and replaced the call that opens a project. An
  upgrade can break archkit's type rules, so the version is pinned and raised on purpose.
- Older Yarn, such as the one Corepack runs outside a project, can't install it. That is why projects start with `npx`.
