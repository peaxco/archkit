#!/bin/sh
# Packs this package for npm: `yarn pack:npm`, or `yarn pack:npm --dry-run` to see what would go. publish.yml publishes
# the tarball in another job, which builds nothing.
#
# npm keeps the archkit command only when "bin" is an object, and it reads "bin" before prepack builds the file it
# points at. Yarn writes "bin" back as a string on every install, so the object form is set here, just for the tarball.
set -eu
cd "$(dirname "$0")/.."

yarn build
cp package.json package.json.release
trap 'mv package.json.release package.json' EXIT
npm pkg delete bin
npm pkg set bin.archkit=dist/cli.js
npm pack "$@"
