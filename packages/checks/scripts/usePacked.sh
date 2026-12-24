#!/bin/sh
# Makes the project in this folder install archkit as npm would deliver it: a package with only the published files, and
# dependencies of its own. Run it after init and git init, before yarn install, with archkit built.
#
# init from a checkout links the checkout through portal:. Yarn gives a linked package no dependencies of its own, so the
# install fails as soon as the project's TypeScript is another version than the one archkit pins.
set -eu
package=$(cd "$(dirname "$0")/.." && pwd)

# In .git, so that the project's own files stay as init made them, and the package goes when the project does.
# Without scripts, because prepack would build again, and delete dist/ under a project that is being made beside this one.
tarball=$(npm pack "$package" --ignore-scripts --silent --pack-destination .git)
npm pkg set "devDependencies.@peax/archkit=file:./.git/$tarball"
