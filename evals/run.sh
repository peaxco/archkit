#!/bin/sh
# Runs the evals with Claude Code's own command, which is installed with Claude Code and not as a package. Arguments go on
# to claude plugin eval, such as --case review-mixed-tests --runs 1.
set -eu
cd "$(dirname "$0")/.."
yarn build
exec claude plugin eval "$PWD" --scaffold --allow-tools Bash Write Edit "$@"
