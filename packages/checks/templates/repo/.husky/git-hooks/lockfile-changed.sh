#!/bin/sh

# $1 and $2: the commits before and after, or --cached HEAD for what a squash merge staged. Quiet when git can't compare
# them, such as right after a clone.
if git diff --name-only "$1" "$2" 2>/dev/null | grep -q '^yarn\.lock$'; then
	echo "yarn.lock changed: the dependencies were updated. Run yarn install."
fi
