#!/bin/sh
# A release says what changed: when package.json raises the version, CHANGELOG.md has a "## <version>" section for it.
# Takes the ref to compare with, such as origin/main.
set -eu
cd "$(dirname "$0")/.."
base=$1

version=$(node -p "require('./package.json').version")
before=$(git show "$base:packages/checks/package.json" | node -p "JSON.parse(require('node:fs').readFileSync(0, 'utf8')).version")
if [ "$version" = "$before" ]; then
	exit 0
fi
if awk -v version="$version" '$1 == "##" && $2 == version { found = 1 } END { exit !found }' CHANGELOG.md; then
	exit 0
fi
echo "package.json raises the version from $before to $version, and CHANGELOG.md has no \"## $version\" section." >&2
exit 1
