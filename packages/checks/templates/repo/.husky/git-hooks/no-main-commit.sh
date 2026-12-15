#!/bin/sh

branch="$(git branch --show-current)"

if [ "$branch" = "main" ] || [ "$branch" = "master" ]; then
	echo "You can't commit directly to the $branch branch. Make a branch first: git switch -c <name>"
	exit 1
fi
