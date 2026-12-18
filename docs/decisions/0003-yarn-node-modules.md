# 0003 Yarn with node_modules

## Decision

Yarn 4, with `nodeLinker: node-modules`, and workspaces for a monorepo. `verify` reports Plug'n'Play.

## Why

- Every tool archkit runs (Biome, fallow, the TypeScript compiler, Vitest, Playwright, drizzle-kit) finds packages in
  `node_modules` without help. With Plug'n'Play some need patches or a loader.
- fallow's checks of unused and undeclared dependencies read `node_modules` and `package.json` the way Node resolves.
- One package manager for every project means one set of hooks, one CI setup and one lockfile format.

## Cost

- Installs are bigger and slower than with Plug'n'Play.
- A project that prefers pnpm or npm has to change its hooks and CI by hand and is outside what `sync` keeps.
