# Changelog

Every release of `@peax/archkit`, newest first. A pull request that raises `version` in `package.json` adds its section
here: CI fails without one.

## 0.7.1 - 2027-01-01

No config changed, so there is nothing new for `sync` to write.

### Fixed

- Mutation testing could fill the memory of a machine with many cores, and the system then stopped its tests halfway. fallow starts a
  runner for every two cores, and one whose tests open databases in memory can take 7 GB. `verify` and `test-facts` now run at most
  four at a time. With more than four cores, a large change can take longer.

## 0.7.0 - 2026-12-30

`verify` can now fail on backend code that passed before: each finding below is new. No config changed, so there is nothing new for
`sync` to write.

### Added

- For backends and Waku apps with a database, two mistakes inside `db.transaction(…)`:
    - `layers/outside-its-transaction`: something still uses the connection from before the transaction, such as `services.db`, or
      `services` passed on whole. Its work stays when the rest is undone.
    - `layers/request-in-transaction`: a `fetch`, or a function from a file with one. It can't be undone, and the transaction waits
      for it.
- `structure/error-code-with-two-statuses`: one error code has two HTTP statuses in the lists of a backend or a Waku app.
- `setup/queue-without-dead-letters`, on Cloudflare: a queue in `wrangler.json` or `wrangler.jsonc` without a second one for messages
  that keep failing. Cloudflare deletes those.
- `layers/request-outside-lib`: a backend calls another service outside `src/lib` and `src/testing`. Decision 0011 has the reasons.
- The skill `archkit-hono-architecture` has a page on Cloudflare: queues, the same code as two Workers, and Hyperdrive.

### Upgrading

- A `fetch` in an action or a route is the finding you are most likely to see. Move it into a client in `src/lib/<service>`, make that
  in `src/app/createServices.ts`, and call it from the action.
- None of these sees everything. `rules/tooling.md` and the skill's pages say what each one misses.

## 0.6.3 - 2026-12-29

No config changed, so there is nothing new for `sync` to write.

### Fixed

- `layers` stopped with "no such file" on an import with a query, such as `import fonts from './fonts.css?url'`. It now
  checks the file behind it, as for any other import.

## 0.6.2 - 2026-12-29

No config changed, so there is nothing new for `sync` to write.

### Changed

- `setup/package-exports` accepts a library that only has commands: `"exports": {}`, with the commands in `bin`. It reports a
  TypeScript file in `bin` that isn't there. Until now a library had to export something from `src/`.

## 0.6.1 - 2026-12-26

No config changed, so there is nothing new for `sync` to write, except in a monorepo with a Waku app.

### Added

- `archkit sync` inside a Waku app of a monorepo: `cd <folder> && yarn run -T archkit sync`. As in a library, it updates the
  app's `.fallowrc.json` and `tsconfig.json`, raises only archkit's tools, and writes nothing outside the app. It also adds a
  `.gitignore` for what builds and browser tests leave behind, unless the repository ignores it already.

### Fixed

- `archkit sync` at the root of a monorepo that `init` made updates the Waku apps in it too, and adds what they need to
  `biome.json`, `.gitignore` and `.prettierignore`. Until now it passed over them, while `setup` asked for those settings.

## 0.6.0 - 2026-12-25

Nothing changes for backends, frontends, libraries and monorepos: no config changed, so there is nothing new for `sync` to write. The
one exception is a package at a version such as `5.0.0-beta.1`, see below.

### Added

- **Waku apps,** a new kind of project: `{ "kind": "waku", "runtime": "cloudflare", "database": true | false }`. One app holds pages,
  server functions, API routes and browser code, in domains as in the other kinds. Decision 0010 has the reasons.
- `archkit init --waku`, with `--database` for Postgres. It starts one app in a repository of its own, with Waku `1.0.0-rc.7` and
  Hono 4. `sync` keeps its configs up to date.
- Structure: a Waku app has a closed list of folders in `src/` (`structure/unknown-source-folder`) and in each domain. New are `pages/`,
  `serverFunctions/` and `upstream/`.
- Layers, for Waku apps:
    - `layers/server-code-in-browser`: what a `'use client'` file imports, directly or through others, may not belong to the server.
    - `layers/server-function-place`, `layers/server-function-directive` and `layers/unchecked-argument`: server functions are in
      `serverFunctions/`, start with `'use server'` and read each argument with a schema.
    - `layers/unreadable-server-function`: the function is written out in its file, and not wrapped or exported from another one.
    - `layers/waku-outside-app`: only `src/app` and the entry files import Waku.
    - `layers/cache-outside-upstream`: only `src/lib/upstream` uses Cloudflare's cache.
    - `layers/pages-are-for-the-app`: only the app and the router import a domain's pages.
- `bundleSize` builds a Waku app. That also finds a static page that needs a request.
- The skill `archkit-waku-architecture`, with an example in `examples/waku`. `archkit skills` copies it into a Waku app.

### Changed

- `sync` raises a package only as far as archkit's template for that kind of project does. This keeps Hono 4 in a Waku app.
- `sync` also raises a version such as `1.0.0-rc.7` or `5.0.0-beta.1` when archkit was tested with a newer one. It left those alone.

## 0.5.1 - 2026-12-25

With a library that runs in a `browser`, run `yarn archkit sync` after updating: `biome.json` gets a new override, and `setup`
fails until it has it. For other projects no config changed.

### Fixed

- `coverage/crap` and `mutation/never-run` asked for unit tests of Storybook's stories in a library. A story, `*.stories.ts` or
  `*.stories.tsx`, now counts as a browser test there, like `*.e2e.ts`: both leave it out, and also a file that stories import
  and no unit test does. `fallow/untested-file` still reports such a file, and all three report one that nothing tests.
  Repeated code, duplication and the limits on complexity count in stories as before, and in apps nothing changes for them.
  Public code that `.storybook/preview.ts` runs around every story, such as a theme's provider, is left out in the same way.
- Both also asked for unit tests of tools' settings, in every kind of project. They now leave out `.storybook/`, and
  `*.config.*` and `vitest.setup.*` at the top of a project. Nothing in `src/` counts as a setting.
- `layers/testing-in-production` refused a library's stories the helpers in `src/testing/`. Stories may now use them, and
  `fallow/test-only-export` no longer reports a helper there that only tests and stories use. The library's other code still
  may not use them, and in an app stories may not either. A helper that a story uses runs in a browser, so
  `layers/server-only-module` and `layers/library-runs-elsewhere` now check it.
- `mutation/low-score` also listed code that no test runs and that needs none: the helpers of tests, the settings of tools and
  what `.fallowrc.json` leaves out. None of it counts in the score.
- `biome/style/noDefaultExport` refused the default exports that Storybook reads. With a library that runs in a `browser`,
  `biome.json` now allows them in `src/**/*.stories.ts` and `.tsx`, and in `main` and `preview` of `.storybook/`. In a monorepo
  that file is shared, so it allows them in the apps beside the library too. `archkit init --library --runs-in browser` adds
  this to the monorepo's `biome.json`.

### Changed

- The rules on tests and libraries say how to run stories as tests: from a config of their own, `vitest.stories.config.ts`.

## 0.5.0 - 2026-12-25

Nothing changes for a project that doesn't use `rulesFrom`. No config changed, so there is nothing new for `sync` to write.

### Added

- `rulesFrom` in the `archkit.json` of a backend, a frontend or a library: dependencies that bring rules of their own, such as
  `"rulesFrom": ["@acme/server"]`. An older archkit refuses the field, so upgrade first.
- `archkit.rules.json` in such a package: which modules, or which of their exports, its users may not import, and what to
  import instead. `rules/libraries.md` has the format, and decision 0009 the reasons.
- The check `packageRules`, in the fast stage. It reports each such import as `packageRules/<package>/<rule>`. It also fails
  when it can't apply the rules: `not-a-dependency`, `not-installed`, `no-rules-file`, `invalid-rules`, `newer-rules`,
  `missing-export` for a replacement that the package doesn't export, and `conflict` for two rules that can't both be followed.
- fallow's `unused-dep` leaves out the packages in `rulesFrom`, which may be there before the first import from them.

## 0.4.3 - 2026-12-25

No config changed, so there is nothing new for `sync` to write.

### Fixed

- `coverage/crap` and `mutation/never-run` failed on code of a library that only its browser tests run, and said that no test
  runs it. Only the unit tests are measured. A file that a `.e2e.ts` test of a library imports, itself or through other files,
  and that no unit test imports in either way, is now left out of both. So nothing reports the branches in it that the browser
  tests miss, or a function that they never call. Code that neither kind of test imports still fails, and nothing changes for
  apps: their browser tests open pages and import no code.

## 0.4.2 - 2026-12-24

`verify` can now fail on changes that passed before: see `mutation/never-run` and `coverage/crap`. No config changed, so there
is nothing new for `sync` to write.

### Changed

- `mutation/never-run` looks at each changed function: it fails when no test runs any changed line of it, also when tests run
  other parts of the change. The score leaves such code out. A function that does nothing but throw or reject needs no test.
- Only the `coverage` check now reports a function that is too complex for how little the tests run of it (`coverage/crap`).
  The `fallow` and `changes` checks guessed that from the imports, and so failed on code that is tested well. They keep the
  limits on complexity itself. So the commit hook no longer sees it, and in a project without any unit test nothing scores
  it: there `fallow/untested-file` reports the code, except the files that `.fallowrc.json` excuses.
- Coverage settings of the project's own don't count in the `tests` check: archkit measures that run itself.

### Fixed

- `coverage/crap` said "measured", but was fallow's guess from the imports, in every project. vitest stops its workers before
  Node writes down what they ran, and Node has no source maps for code that Vite compiled. archkit now measures inside
  vitest's workers, still without a coverage package. A function that the tests run well passes, and one that they barely run
  fails. Code that no unit test loads counts as not run. When nothing was measured, `coverage/failed` says so.
- `archkit sync` inside a library raises only the versions of archkit's tools there: `fallow`, `typescript`, `vite`, `vitest`
  and vitest's own packages. It also raised the library's other packages, such as `zod`, above what the rest of the monorepo
  has.
- `archkit sync` keeps the `lib` of a library's `tsconfig.json` when `setup` accepts it.
- `mutation/failed` with "executes no tests in a mutant run", by chance or whenever only property tests run the change.
  `@fast-check/vitest` puts a new random seed in each test's name, so fallow didn't find the test again. While archkit breaks
  code, property tests now have one fixed seed, unless the project sets its own. The `tests` check keeps the random ones.

## 0.4.1 - 2026-12-24

`verify` can now fail on changes that passed before: see `mutation/never-run`. No config changed, so there is nothing new for
`sync` to write.

### Added

- `archkit sync` inside a library of a monorepo: `cd <folder> && yarn run -T archkit sync`. It updates the library's
  `.fallowrc.json`, `tsconfig.json` and tool versions, and nothing else in the repository. So a monorepo can move to archkit
  one package at a time. At a root that `init` didn't make, `sync` still refuses, and now names this way.
- `mutation/never-run`: a change with code to measure, of which no test runs any. Until now mutation testing was skipped for
  it, as if there were nothing to measure. Helpers of tests are left out, and so is code that needs no test: what
  `.fallowrc.json` excuses from `coverage-gaps`, such as `src/server.ts`.

### Changed

- Mutation testing measures only the new lines of a file that moved to a package from elsewhere in the repository, or that git
  doesn't know yet after a move. Code that moved into another file still counts as new.
- The fixes that `setup` names say `yarn run -T archkit sync`, which works at the root and in a library.

### Fixed

- `mutation/failed` on a change to only a workspace's `package.json`, or another file that the root of the monorepo has too.
- `archkit sync` keeps the order of the fields in `package.json`.

## 0.4.0 - 2026-12-24

After updating, run `yarn archkit sync`: `biome.json` and `.fallowrc.json` get new rules, and `setup` fails until they have
them. `verify` can now fail on code and tests that passed before.

### Added

- A kind for packages that others use: `{ "kind": "library", "runsIn": "anywhere" }` in `archkit.json`, or `"server"` or
  `"browser"`. Its folders are its own; `src/domains` is optional and follows the rules of domains where it exists.
- `archkit init --library --runs-in anywhere|server|browser` starts one, or adds `packages/<name>` at the root of a monorepo.
  `sync` keeps the configs of every library current, wherever it is.
  For one that runs in a browser, the workflow installs Chrome once the library has Playwright.
- `rules/libraries.md`: when to make a library, what is public, and where it runs.
- For a library: `setup/typescript` refuses the DOM's types unless it runs in a `browser`, `setup/package-exports` wants
  `exports` in `package.json`, `layers/environment` refuses every environment variable, `layers/server-only-module` refuses
  Node's modules unless it runs on a `server`, and tests outside `src/` are reported.
- `layers/library-runs-elsewhere`: code that uses a library made for another place, such as a frontend that imports one for
  servers.
- `packageCycles`: in a monorepo, packages that need each other. Dev dependencies count too, and a version from the
  registry (`npm:1.0.0`) doesn't.
- `setup/fallow` refuses a `fallow-ignore-next-line` for files that import each other in a circle, and one that names no rule.
- `mutation/untested-refusal`: in changed code, a permission check that can be taken out without any test failing. It is an
  `if` that throws `FORBIDDEN`, `UNAUTHENTICATED` or an error that `defineErrors` gives status 401 or 403. It fails
  whatever the mutation score is. A check inside a shared helper counts as tested once one test sees it refuse.
- `structure/fakes-own-code`: `vi.mock` or `vi.doMock` of our own code. `{ spy: true }` is allowed, because it keeps the
  real one.
- `structure/checks-a-constant`: a test that only checks values it writes out itself, such as `expect(true).toBe(true)`.
- `structure/always-skipped`: `skipIf(true)` and `runIf(false)`.
- Biome rules for a backend: `noAwaitInLoops`, outside tests and scripts.
- Biome rules for a backend with a database: `noDrizzleDeleteWithoutWhere` and `noDrizzleUpdateWithoutWhere` outside tests,
  and `noDrizzleDbObjectInsideTransaction`. They go by the names `db` and `tx`, so `services.db` is not seen.

### Changed

- Mutation testing in a backend also breaks code that reaches the database, which fallow leaves out by itself. That is
  where the permission checks are. The score of a backend can move. Meanwhile its tests can't reach the network.
- archkit's type rules read the code with TypeScript 7.1.2 instead of 7.0.2, and `sync` raises a project's TypeScript to it.
- A mutation score that is too low is reported as `mutation/low-score`, with each change that no test noticed, and the
  tests that failed before anything was changed as `mutation/test-left-out`.

### Fixed

- `test-facts` sees `vi.mock(import('./file.ts'))` as a fake of our own code.

### Security

These matter on a machine that several people use, where all of them can write to `/tmp`.

- archkit and the Claude plugin's stop hook no longer run tools from a `node_modules/.bin` around the project that another
  user could have put there.
- `archkit sync`, `archkit test-facts` and the `changes` check no longer look for `diff` and `git` around the temporary
  folder.
- The stop hook keeps what it remembers in a temporary folder that only its user can use.

## 0.3.1 - 2026-12-18

### Fixed

- The `changes` check and `archkit test-facts` find removed tests before they are committed. When the tested code had moved to a
  file that git didn't know yet, `verify` passed and CI failed after the commit. Tests that only moved to a new file are no
  longer reported before the commit.

## 0.3.0 - 2026-12-18

### Added

- `archkit sync [--check] [--overwrite]` brings a project's configs, Biome plugins, hooks and tool versions up to the
  installed archkit, and keeps the project's own settings, also another `module` and `moduleResolution` in `tsconfig.json`.
- `archkit skills [--check]` copies the skills and rules of the installed archkit into `.claude`, for agents that load no
  plugins. `verify` reports copies from another version as `setup/skills-outdated`.
- `verify --only <checks>` runs named checks. `verify --fast --if-changed` does nothing when no file changed since the
  fast checks last passed.
- Each check reports how long it took, and the report ends with a summary line. A local skip that would fail in CI says
  `(fails in CI)`.
- `layers/dynamic-import-path`: an `import()` whose path is built while the code runs.
- `layers/route-try-catch`: a `try` in a backend route.
- A check that throws is reported as `crashed`, the other checks still run, and `verify` exits with 3.
- Tools that run too long are stopped, with every process they started, and reported as `<check>/timed-out`: 5 minutes
  for the fast checks, 15 for others.
- `layers/folder-internals`: a folder with an `index.ts` is used through it, also by types and by tests of other folders. The
  folder's own files and tests import each other directly, and so do the nearest tests of a folder that may have none. An
  `index.ts` that a generator writes doesn't count. Inside a domain, `actions/`, `features/`, `routes/` and `schemas/` are exempt:
  their `index.ts` is for the app and other domains.
- `structure/missing-folder-index`: `utils/`, `hooks/`, `constants/`, `config/` and each folder of `src/lib/` have an
  `index.ts`.
- `structure/constants-place`, `structure/small-constants-file`, `structure/errors-file` and `structure/small-type-files`: a
  domain's constants are in `constants.ts`, or in a folder split by topic with its errors in `errors.ts`, and neither constants
  nor types get a file each.
- A domain may use the schemas in another domain's `schemas/index.ts`, when it declares the dependency. `archkit sync` adds the
  file to `publicFiles` in `.fallowrc.json`.
- `structure/copied-schema`: a schema that two domains define under one name.
- `structure/repeated-code`: a function, type or value that two files declare with the same code, too short for fallow to see.
- `structure/many-small-files`: six or more files with one small thing each in a domain's `utils/`, `schemas/`, `models/`, `api/`,
  `hooks/` or `state/`. `structure/small-constants-file` also looks at `src/testing`.
- `structure/repeated-error-codes`: a list of domains' error codes, written by hand outside the domains.
- `layers/hono-outside-routes`: Hono in a domain's folder other than `routes/`.
- `layers/only-tests-read-it`: a field of a domain's constants that only tests read.
- `layers/untyped-package`: a package whose type files can't find each other, so that everything it exports is `any`.
- `structure/repeated-code` also looks at tests and their helpers, apart from the app's code. Code that uses something its file
  declares differently, or imports from another module, is no copy.
- `structure/repeated-text`: a sentence of 40 characters or more that three files of the app write out.
- `structure/split-tests`: several test files about one source file that fit in one. Files with different `vi.mock` calls or
  environments stay apart.
- `.live.test.ts`: a test that calls a real service and runs only with `vitest.live.config.ts`. `setup/live-tests` checks that the
  unit tests leave it out, and `structure/test-name` reports a test inside `__tests__/support/`.
- `layers/only-tests-pass-it`: an option of a function that tests pass and the app never does.
- `setup/code-owners`: a line in `CODEOWNERS` that matches no file.
- The boolean plugins also report an optional boolean in a domain's types and schemas.
- Code that two or more routes import may sit beside their folders in `routes/`.
- `defineErrors` gives its `codes`, so that `src/app` can collect them and nobody lists them by hand.
- `layers/only-tests-use-it`, and fallow's `test-only-exports` is on: a file or an export that only tests use fails. In a new
  project, what `src/lib` exports may wait for the first domain. Generated code, web workers and `import.meta.glob` count as
  use.
- The boolean plugins also report a boolean beside the reason for it, such as `unavailable` with `unavailableReason`.
- archkit says which Node it needs, and exits with 2, when started by an older one. A flag it doesn't know also exits
  with 2.

### Changed

- A file is about one topic and may export several values, under any name. One value per file, named after it, is now only for
  actions, components (every `.tsx`), features and routes.
- Biome no longer wants a file in `hooks/` or `api/` named after an export. In an existing frontend, `archkit sync` adds the
  new entry to `overrides` in `biome.json` and leaves the old one, which still names those two folders: delete it.
- `setup/typescript` wants `scripts/` type checked. `archkit sync` adds it to `include` in `tsconfig.json`.
- Templates: the unit tests leave out `*.live.test.ts`. In an existing project, add it to `exclude` in `vitest.config.ts` before
  the first live test.
- Templates: `src/lib/<folder>` has an `index.ts`, and its tests moved from `src/lib/__tests__/` to
  `src/lib/<folder>/__tests__/`.
- `archkit sync` updates a fallow zone in place. It used to add a second zone with the same name.
- Which files change together, which fallow prints beside its findings, no longer counts as a failure when something else
  fails.
- `--json` prints `{ schemaVersion: 1, archkit, stage, durationMs, projects }` instead of the bare list of projects.
- The setup check's findings have their own rule ids, such as `setup/gate-missing` and `setup/node-version`, in place of
  `setup/config`.
- Copies of archkit's commitlint and Prettier configs that differ from archkit's are reported. Line endings don't count.
- The Claude plugin carries the package's version.
- The stop hook sends Claude back only when the checks report findings, tells the person when they still fail after
  Claude's fix, works with archkit versions older than the plugin, and finds Node in fnm, mise, asdf, Volta and Homebrew.
- In `--ci`, the summary line counts a skip that fails the run as failed.

## 0.2.5 - 2026-12-17

- Scan only pushable refs for secrets in history.

## 0.2.4 - 2026-12-17

- Let scripts in nested folders stay outside every zone.

## 0.2.3 - 2026-12-16

- Let an added suppression warn without failing the changes check.

## 0.2.2 - 2026-12-16

- Let a backend keep scripts that a person runs by hand.

## 0.2.1 - 2026-12-16

- Let an upgrade lower a fallow rule without failing the changes check.

## 0.2.0 - 2026-12-16

- Gate on security, measured coverage and weakened tests.
- Hide whole Digest values and all-caps schemes in logs, and keep the ends of stack frames.

## 0.1.3 - 2026-12-16

- Hide short credentials, encoded names and stack secrets in new projects' logs.

## 0.1.2 - 2026-12-15

- Skip the changes review of a change that starts the project.

## 0.1.1 - 2026-12-15

- Build before publishing, so the package keeps its command.

## 0.1.0 - 2026-12-15

- First release as `@peax/archkit`, with `init`, `verify`, `test-facts` and `test-verdicts`.
