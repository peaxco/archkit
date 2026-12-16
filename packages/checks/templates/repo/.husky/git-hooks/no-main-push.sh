#!/bin/sh

# Git names what each push updates on its standard input: <local ref> <local sha> <remote ref> <remote sha>.
# The remote ref decides, not the branch that is checked out: git push origin HEAD:main from a branch is refused too.
while read -r _local_ref _local_sha remote_ref _remote_sha; do
	case "$remote_ref" in
	refs/heads/main | refs/heads/master)
		echo "You can't push directly to ${remote_ref#refs/heads/}. Push a branch and open a pull request."
		exit 1
		;;
	esac
done
exit 0
