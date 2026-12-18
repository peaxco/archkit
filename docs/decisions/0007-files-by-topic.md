# 0007 Files by topic, folders behind an index.ts

2026-12-18

## Decision

A file holds one topic of the business and may export several values. Only an action, a component, a feature and a route
have a file each. A domain's constants start in one `constants.ts`. A folder of helpers has an `index.ts`, and nobody
outside the folder imports anything else from it.

## Why

- The earlier rule, one value per file, gave folders of a dozen files with a constant or a type each. The topic was
  spread over all of them, and the same type was written twice without anybody noticing.
- Without an `index.ts`, nothing says which of twenty utils are meant for others. Each one was imported by its path, so
  none could change freely.

## Cost

- A script can't tell a good split from a bad one. It reports tiny files, repeated code and misplaced errors; the review
  judges the rest. Six small files in a folder is a guess at where too many begins.
- A file's name no longer always says what it exports. Editors and `yarn fallow inspect` find an export by its name.
- One more file per folder, and a line to add when something becomes public.
