#!/usr/bin/env bash
# Needs Node 24 and a built archkit (yarn build).
set -eu
node "$(dirname "$0")/../../packages/checks/dist/cli.js" init --backend --database --name demo
git init -q -b main
# A fresh machine, such as a CI runner, has no name to commit with.
git config user.name Eval && git config user.email eval@example.com
sh "$(dirname "$0")/../../packages/checks/scripts/usePacked.sh"
yarn install
git add -A && git commit -qnm "chore: start"
git switch -qc feat/new
