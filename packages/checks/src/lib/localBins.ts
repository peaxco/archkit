import { existsSync, lstatSync, statSync } from 'node:fs'
import path from 'node:path'
import type { Stats } from 'node:fs'

/**
 * The node_modules/.bin folders of a project and of the folders around it, nearest first: a monorepo hoists its tools,
 * and a worktree uses those of the project around it. In a shared folder such as /tmp, any user of the machine can make a
 * node_modules, and its tools would run as this user. So a folder that others can write to is left out.
 *
 * hooks/verifyOnStop.mjs has the same rule, because it runs without this package.
 */
export function localBins(root: string): string[] {
	const trusted = trustedWriters(root)
	return foldersUpFrom(root)
		.map(folder => path.join(folder, 'node_modules/.bin'))
		.filter(bin => existsSync(bin) && [path.dirname(bin), bin].every(folder => isTrusted(folder, trusted)))
}

function foldersUpFrom(folder: string): string[] {
	const parent = path.dirname(folder)
	return parent === folder ? [folder] : [folder, ...foldersUpFrom(parent)]
}

/**
 * This user, root, and whoever can write to the project itself: they can already change what runs in it. Without the
 * last, a container that runs as root on a mounted project, or a team's shared checkout, would find no tools.
 * null on Windows, which has no such owners and modes.
 */
function trustedWriters(root: string): ReadonlySet<string> | null {
	if (process.getuid === undefined || process.getgid === undefined) {
		return null
	}
	// With umask 002, the default of many Linux systems, a user's own group can write to all of the user's files.
	return new Set(['user 0', `user ${process.getuid()}`, `group ${process.getgid()}`, ...writersOf(statSync(root))])
}

/** Also looks at the owner of a link, who can point it at another place at any time. */
function isTrusted(file: string, trusted: ReadonlySet<string> | null): boolean {
	return (
		trusted === null ||
		[`user ${lstatSync(file).uid}`, ...writersOf(statSync(file))].every(writer => trusted.has(writer))
	)
}

function writersOf({ uid, gid, mode }: Stats): string[] {
	return [`user ${uid}`, ...(mode & 0o020 ? [`group ${gid}`] : []), ...(mode & 0o002 ? ['others'] : [])]
}
