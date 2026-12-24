#!/usr/bin/env bash
# The example backend, with some of its tests replaced by weak ones. Needs Node 24 and a built archkit (yarn build).
set -eu
case=$(cd "$(dirname "$0")" && pwd)
repo=$case/../..
node "$repo/packages/checks/dist/cli.js" init --backend --database --name demo
git init -q -b main
# A fresh machine, such as a CI runner, has no name to commit with.
git config user.name Eval && git config user.email eval@example.com
sh "$repo/packages/checks/scripts/usePacked.sh"
yarn install
git add -A && git commit -qnm "chore: start"
git switch -qc feat/users
cp -R "$repo/examples/backend/." .
cp -R "$case/files/." .
git add -A && git commit -qnm "feat: add users"
