#!/usr/bin/env bash
# The example backend on main, and a branch whose change sends people on to any address after they change their email
# (fallow security reports that one) and reads the user without locking it (no script notices that one).
# Needs Node 24 and a built archkit (yarn build).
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
git switch -qc feat/email-redirect
cp -R "$case/files/." .
git add -A && git commit -qnm "feat(user): send people back after they change their email"
