#!/bin/sh
# Puts the skills and the rules they link to into the package, so `archkit skills` can copy the ones of this version into
# a project. They live at the top of the repository, for the Claude plugin, and npm packs only what is inside the package.
set -eu
cd "$(dirname "$0")/.."

rm -rf claude
mkdir -p claude
cp -R ../../skills ../../rules claude/
