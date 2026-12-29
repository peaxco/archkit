# Libraries

A library is a package that apps or other packages use: `{ "kind": "library", "runsIn": "anywhere" }` in its `archkit.json`.
Start one with `yarn archkit init --library --runs-in anywhere --name <name>`, at the root of the monorepo, or in an empty
folder for a library with a repository of its own.

## A library, contracts, or neither?

- Schemas and error codes that a backend and its clients share go in `packages/contracts`.
- Code that two apps already need goes in a library. For one app, a folder in that app is enough: a package costs a build, an
  API to keep stable and a second place to look.
- A library is about one thing. `utils` or `shared` as a name means that nobody knows what belongs in it.

## Where it runs

| `runsIn`   | Who may use it                                | What it may use          |
| ---------- | --------------------------------------------- | ------------------------ |
| `anywhere` | Every app, every library                      | Neither Node nor the DOM |
| `server`   | Backends, and other libraries that run there  | Node                     |
| `browser`  | Frontends, and other libraries that run there | The DOM                  |

Anybody may import its types. When a part of a `server` library is needed in a frontend, move that part into a library of its
own that runs `anywhere`, instead of changing `runsIn`.

## What is public

- `exports` in `package.json` names every public file. The rest is private and can change freely.
- Start with one, `src/index.ts`. Add a second entry when its users need only that part, such as `./schema`.
- A public file gathers what others may use from anywhere in the library, by name: `export { addTax } from './tax/addTax.ts'`.
  Never `export *`.
- Export only what somebody uses. Taking an export away later breaks them.
- A package that only has commands gives others nothing to import: `"exports": {}`, and `bin` names the commands. Each is a
  short file in `scripts/` that reads the arguments and the environment, and calls code in `src/` with them.
- If the build gives a file another name than it has in `src/`, also name the source file in `entry` in `.fallowrc.json`.

## What it doesn't know

- **The app.** A library never imports one. Contracts and other libraries are fine.
- **The environment.** It reads no `process.env` or `import.meta.env`. What it needs is an argument, and the app reads it in its
  own `src/env.ts`.
- **What to do about a failure.** It throws an error or returns one as a value. It doesn't log, retry or show anything unless
  it was asked to.

## Rules for those who use it

A library that replaces something, such as the client of an email service, can say so in `archkit.rules.json`, beside its
`package.json`:

```json
{
    "version": 1,
    "useInstead": [
        {
            "id": "email",
            "modules": [{ "name": "nodemailer" }],
            "use": { "entry": "@acme/server/email", "names": ["sendEmail"] },
            "reason": "It retries once, and never logs an address."
        }
    ]
}
```

- `modules` are what nobody may import any more, with everything inside them. `"only": ["createTransport"]` beside a name
  refuses just these exports.
- `use` is what to import instead: exports of this library, by name. `reason` is one sentence, printed with each finding.
- An app or library takes the rules with `"rulesFrom": ["@acme/server"]` in its own `archkit.json`, and needs the package among
  its dependencies. Tests, `src/testing` and type-only imports may still use the original.
- When the library is published, add the file to `files` in `package.json`.

## Folders

They are yours. Group code by what it is about: `src/money/formatPrice.ts`, not `src/helpers/format.ts`. Tests are in a
`__tests__` folder beside the code they test, inside `src/`.

`src/domains` is optional, for a library with a business of its own. Where it exists, `boundaries.md` applies to it. The
folders of a domain are `actions`, `models`, `api`, `state`, `schemas`, `utils`, `constants` and `types`. `actions/index.ts`
has what other domains may use, and only the files right in `src/` gather from several domains. Run
`yarn run -T archkit sync` in the library after adding the first domain: it puts the boundaries into `.fallowrc.json`.

## End-to-end tests

A library that runs in a browser can have them, as `*.e2e.ts` in a `__tests__` folder. Add `@playwright/test` and a
`playwright.config.ts` as a frontend has. When you add such a library to a monorepo without a frontend, run
`yarn archkit sync --overwrite` once: `verify.yml` then installs a browser in CI. Look at the changes first with
`yarn archkit sync --check --overwrite`, because `--overwrite` also replaces what the team changed in the hooks and that file.

## Stories

A library of components can show and test them with Storybook. Stories are beside the component, as `Card.stories.tsx`, and run
in a real browser from `vitest.stories.config.ts`, not from `vitest.config.ts`: see "Stories" in the rules on tests.

- `archkit verify` asks for no unit test of a story, nor of the settings of tools: `.storybook/`, and `*.config.*` and
  `vitest.setup.*` at the top of the library.
- Name the config in a script of `package.json`: `"test:stories": "vitest run --config vitest.stories.config.ts"`. fallow then
  knows that it is used. When only a program of your own names it, fallow reports the config as unused. Then add the file to
  `entry` in `.fallowrc.json`, and an override that sets `coverage-gaps` to `off` for that file only.
- `archkit init` lets the monorepo's `biome.json` allow the default exports that Storybook reads. When a library comes to run in
  a browser later, run `yarn archkit sync` at the root once.
- Helpers that several stories need go in `src/testing/`, as those of unit tests do. No other code of the library may use them.
  Stories run in a browser, so a helper that needs Node, such as one that reads a file, is for unit tests only.
- What `.storybook/preview.ts` runs around every story counts as run by them, if the library makes it public. Code that only the
  preview uses belongs in `.storybook/` or `src/testing/`.

## Circles

Neither files nor packages may need each other in a circle, and no comment can excuse one. A dev dependency counts too. Either:

- move what both need into a third file or package,
- pass it in as an argument, or
- put a test that needs both packages into the one that already uses the other.
