#!/bin/sh
# Publishes this package to npm: `yarn release`, or `yarn release --dry-run` to see what would go.
#
# npm keeps the archkit command only when "bin" is an object, and it reads "bin" before prepack builds the file it
# points at. Yarn writes "bin" back as a string on every install, so the object form is set here, just for the publish.
set -eu
cd "$(dirname "$0")/.."

yarn build
cp package.json package.json.release
trap 'mv package.json.release package.json' EXIT
npm pkg delete bin
npm pkg set bin.archkit=dist/cli.js
npm publish "$@"
