# Changelog

Every release of `@peax/archkit`, newest first. A pull request that raises `version` in `package.json` adds its section
here: CI fails without one.

## Unreleased

### Added

- `archkit sync [--check] [--overwrite]` brings a project's configs, Biome plugins, hooks and tool versions up to the
  installed archkit, and keeps the project's own settings.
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
- archkit says which Node it needs, and exits with 2, when started by an older one. A flag it doesn't know also exits
  with 2.

### Changed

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
