# 0001 Biome for code, fallow for the graph

## Decision

Biome lints and formats TypeScript, JSON and CSS, with archkit's rules as Grit plugins. fallow checks what needs the
whole import graph: boundaries between zones, unused files, exports and dependencies, duplication, complexity against
coverage, and a review of a branch. Prettier formats only Markdown and YAML, which Biome doesn't.

## Why

- One fast tool for each file a commit stages: Biome checks a file in milliseconds, so the commit hook can run it.
- Rules about structure (which layer may import which) are rules about the graph, not about one file. fallow knows the
  graph, so it also answers questions before an edit (`fallow guard`, `fallow inspect`) instead of only after.
- Grit plugins let archkit add rules such as "a boolean field that can grow" without a lint framework of its own.

## Cost

- Two configs to keep in step. archkit owns most of both and `archkit sync` restores them.
- Some ESLint rules have no Biome equivalent; archkit's own checks cover the ones it needs.
