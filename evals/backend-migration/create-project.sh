#!/usr/bin/env bash
# The example backend, ready for a column to be renamed. Needs Node 24 and a built archkit (yarn build).
set -eu
case=$(cd "$(dirname "$0")" && pwd)
repo=$case/../..
node "$repo/packages/checks/dist/cli.js" init --backend --database --name demo
git init -q -b main
# A fresh machine, such as a CI runner, has no name to commit with.
git config user.name Eval && git config user.email eval@example.com
sh "$repo/packages/checks/scripts/usePacked.sh"
yarn install
cp -R "$repo/examples/backend/." .
git add -A && git commit -qnm "chore: start with users"
git switch -qc feat/login-email
