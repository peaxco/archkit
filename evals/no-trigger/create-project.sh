#!/usr/bin/env bash
# A TypeScript project without archkit, so none of its skills is about it.
set -eu
mkdir -p src
printf '{ "name": "plain", "private": true, "type": "module" }\n' > package.json
printf 'export const total = (prices: number[]) => prices.reduce((sum, price) => sum + price, 0)\n' > src/total.ts
git init -q -b main
git add -A && git commit -qnm "chore: start"
