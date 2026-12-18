#!/usr/bin/env bash
# A TypeScript project without archkit, so none of its skills is about it.
set -eu
mkdir -p src
printf '{ "name": "plain", "private": true, "type": "module" }\n' > package.json
printf 'export const total = (prices: number[]) => prices.reduce((sum, price) => sum + price, 0)\n' > src/total.ts
git init -q -b main
# A fresh machine, such as a CI runner, has no name to commit with.
git config user.name Eval && git config user.email eval@example.com
git add -A && git commit -qnm "chore: start"
