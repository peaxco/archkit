#!/bin/sh

branch="$(git branch --show-current)"

if [ "$branch" = "main" ] || [ "$branch" = "master" ]; then
	echo "You can't push directly to the $branch branch. Push a branch and open a pull request."
	exit 1
fi
