#!/usr/bin/env bash
# An empty folder: the agent starts the project itself.
set -eu
git init -q -b main
# A fresh machine, such as a CI runner, has no name to commit with.
git config user.name Eval && git config user.email eval@example.com
