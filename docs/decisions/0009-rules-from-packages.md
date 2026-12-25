# 0009 A package can bring rules for those who use it

2026-12-25

## Decision

A backend, a frontend or a library can take extra rules from its dependencies. It names them in its `archkit.json`:
`"rulesFrom": ["@acme/server"]`. The package has them in `archkit.rules.json`, beside its `package.json`. The check
`packageRules` applies them.

- **Rules are data.** archkit reads them and runs nothing from the package.
- **A package can only add rules.** Nothing in the file can switch off or loosen one of archkit's.
- **Only packages that a project names count,** and they must be among its dependencies. The rules a package takes itself are
  not passed on.
- **What can't be checked fails:** a package that isn't installed, a file that isn't valid or is made for a newer archkit, and
  a rule that sends to an export the package doesn't have.
- **For now there is one kind of rule:** import this instead of that. Types and tests may import the original.

## Why

- A team has its own way to send an email or report an error, in a package of its own. Its apps should use that, and archkit
  can't know such a package, least of all a private one.
- The rules are in the package that they are about, so both change in one version.
- Rules as code would make archkit's internals an API that can't change any more. A project that needs more can add a Biome
  plugin of its own.
- The rules run in archkit and not as `noRestrictedImports` in `biome.json`. In a monorepo that file is at the root, for every
  app, and may not be archkit's. A copy of the rules in it would also go stale with each new version of the package.

## Cost

- An editor doesn't underline these findings: only `archkit verify` knows them.
- Whoever writes the package decides what its users may import, and writes text that an agent reads in the findings. Name only
  packages you trust with that.
- Only imports are seen. Code that does the same by hand, such as a `fetch` to the service itself, passes.
- An older archkit refuses `rulesFrom` in `archkit.json`, so upgrade archkit first.
