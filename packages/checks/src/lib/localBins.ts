import { existsSync, lstatSync, statSync } from 'node:fs'
import path from 'node:path'
import type { Stats } from 'node:fs'

/**
 * The node_modules/.bin folders of a project and of the folders around it, nearest first: a monorepo hoists its tools,
 * and a worktree uses those of the project around it. In a shared folder such as /tmp, any user of the machine can make a
 * node_modules, and its tools would run as this user. So a folder that others can write to is left out, unless it is the
 * project's own.
 *
 * hooks/verifyOnStop.mjs has the same rule, because it runs without this package.
 */
export function localBins(root: string): string[] {
	const trusted = trustedWriters(root)
	const own = new Set(checkoutFolders(root))
	return foldersUpFrom(root)
		.map(folder => ({ folder, bin: path.join(folder, 'node_modules/.bin') }))
		.filter(
			({ folder, bin }) =>
				existsSync(bin) &&
				([path.dirname(bin), bin].every(place => isTrusted(place, trusted)) ||
					(own.has(folder) && isClosed(folder, trusted))),
		)
		.map(({ bin }) => bin)
}

function foldersUpFrom(folder: string): string[] {
	const parent = path.dirname(folder)
	return parent === folder ? [folder] : [folder, ...foldersUpFrom(parent)]
}

/** The project, and what is around it up to the top of its git checkout, where a monorepo has its node_modules. */
function checkoutFolders(root: string): string[] {
	const folders = foldersUpFrom(root)
	const top = folders.findIndex(folder => existsSync(path.join(folder, '.git')))
	return folders.slice(0, Math.max(top, 0) + 1)
}

/**
 * This user, root, and whoever can write to the project itself: they can already change what runs in it. Without the
 * last, a container that runs as root on a mounted project, or a team's shared checkout, would find no tools.
 * The user's own group isn't enough: on macOS, every user of the machine is in the same one.
 * null on Windows, which has no such owners and modes.
 */
function trustedWriters(root: string): ReadonlySet<string> | null {
	return process.getuid === undefined
		? null
		: new Set(['user 0', `user ${process.getuid()}`, ...writersOf(statSync(root))])
}

/**
 * Whether only trusted users can put something in this folder. A node_modules in it is then theirs, whatever its own
 * owner and mode are: that of a container's volume can belong to a third user, or be open to everyone.
 */
function isClosed(folder: string, trusted: ReadonlySet<string> | null): boolean {
	return writersOf(statSync(folder)).every(writer => writer !== 'others' && (trusted?.has(writer) ?? true))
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
