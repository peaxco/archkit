/**
 * Runs the fast checks when Claude wants to stop, and sends it back once if they fail. Only when files changed since the
 * person's message: a question about unfinished work must not make Claude start fixing it. When they still fail after
 * that, the person is told. archkit skips the run when nothing changed since the checks last passed.
 * Says nothing in projects without archkit. Plain JavaScript, because it may be started by an older Node.
 */
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import {
	existsSync,
	lstatSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	statSync,
	writeFileSync,
} from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const NEEDED_NODE = 24
const BIN = 'node_modules/.bin/archkit'
const TIME_LIMIT = 150_000
/**
 * What the hook remembers between the person's message and Claude's stop, one file for each session. Each user of the
 * machine has a folder of their own, because the temporary folder can be shared. Windows has no user ids.
 */
const MEMORY = path.join(os.tmpdir(), `archkit-hook-${process.getuid?.() ?? os.userInfo().username}`)
const WEEK = 7 * 24 * 60 * 60 * 1000
const UNKNOWN_FLAG = /Unknown option '--if-changed'/
/** A line of the report for a check with findings. */
const FAILED = /^\S*\s*FAILED\s/m

const answer = handle(JSON.parse(readFileSync(0, 'utf8')))
if (answer !== null) {
	console.log(JSON.stringify(answer))
}

function handle(input) {
	const root = findRoot(input.cwd)
	if (root === null) {
		return null
	}
	const memory = path.join(MEMORY, String(input.session_id).replace(/[^\w-]/g, '_'))
	if (input.hook_event_name === 'UserPromptSubmit') {
		remember(memory, changes(root))
		return null
	}
	const before = isPrivate(MEMORY) && existsSync(memory) ? readFileSync(memory, 'utf8') : ''
	if (changes(root) === before) {
		return null
	}
	const answer = verify(root)
	// Claude was already sent back once. A second time could go on forever, so the person decides.
	if (input.stop_hook_active && answer?.decision === 'block') {
		return { systemMessage: 'archkit verify --fast still fails after Claude tried to fix it. Run it to see why.' }
	}
	return answer
}

/**
 * Also deletes what sessions of more than a week ago left. Remembers nothing when somebody else made the folder: they
 * could read what is written there, or turn it into a link to a file of this user. The stop then always checks.
 */
function remember(file, content) {
	if (!makePrivate(MEMORY)) {
		return
	}
	for (const name of readdirSync(MEMORY)) {
		const old = path.join(MEMORY, name)
		if (Date.now() - (statSync(old, { throwIfNoEntry: false })?.mtimeMs ?? Date.now()) > WEEK) {
			rmSync(old, { force: true })
		}
	}
	// Renamed into place, so a stop never reads half a file, and nothing is written through a link.
	const written = `${file}.${randomUUID()}`
	writeFileSync(written, content, { flag: 'wx', mode: 0o600 })
	renameSync(written, file)
}

function makePrivate(folder) {
	try {
		mkdirSync(folder, { recursive: true, mode: 0o700 })
	} catch {
		// Something else has its name, or the place can't be written to.
		return false
	}
	return isPrivate(folder)
}

/** Whether it is a folder, not a link to one, that only this user can use. Windows keeps each user's files apart itself. */
function isPrivate(folder) {
	const stats = lstatSync(folder, { throwIfNoEntry: false })
	if (stats === undefined || !stats.isDirectory()) {
		return false
	}
	return process.getuid === undefined || (stats.uid === process.getuid() && (stats.mode & 0o077) === 0)
}

function verify(root) {
	const bin = findBin(root)
	if (bin === null) {
		return warn('its packages are not installed. Run yarn install')
	}
	const node = findNode()
	if (node === null) {
		return warn(`it needs Node ${NEEDED_NODE} or newer, and this is ${process.version}`)
	}
	const run = flags =>
		spawnSync(bin, ['verify', '--fast', ...flags], {
			cwd: root,
			encoding: 'utf8',
			timeout: TIME_LIMIT,
			env: { ...process.env, PATH: `${node}${path.delimiter}${process.env.PATH}` },
		})
	const result = run(['--if-changed'])
	// A project can be on an archkit older than this plugin, which doesn't know the flag yet.
	return explain(UNKNOWN_FLAG.test(result.stderr ?? '') ? run([]) : result)
}

/**
 * 1 with a report is findings, for Claude to fix. 2 is a config archkit can't read, 3 a bug in archkit, and 1 without a
 * report something else that went wrong: the person's to see.
 */
function explain({ status, stdout, stderr, error }) {
	if (error !== undefined) {
		return warn(error.message)
	}
	if (status === 0) {
		return null
	}
	if (status === 1 && FAILED.test(stdout)) {
		return { decision: 'block', reason: `archkit verify --fast failed. Fix the code, not the checks.\n\n${stdout}` }
	}
	return warn(`${stderr}${stdout}`.trim().slice(-500) || `it ended with ${status}`)
}

/**
 * The highest folder with archkit.json: in a monorepo, its root checks every workspace. It stays inside the git checkout,
 * because a worktree in .claude/worktrees is inside another one, where this session changes nothing.
 */
function findRoot(start) {
	const parent = path.dirname(start)
	const isTop = parent === start || existsSync(path.join(start, '.git'))
	const above = isTop ? null : findRoot(parent)
	if (above !== null) {
		return above
	}
	return existsSync(path.join(start, 'archkit.json')) ? start : null
}

/**
 * A worktree without packages of its own finds those of the project around it, as Node does. In a shared folder such as
 * /tmp, any user of the machine can put an archkit, which would run as this user. So one that others can change is
 * passed over, unless it is the project's own. The rule is that of packages/checks/src/lib/localBins.ts.
 */
function findBin(root) {
	const trusted = trustedWriters(root)
	const own = new Set(checkoutFolders(root))
	const found = foldersUpFrom(root).find(folder => {
		const bin = path.join(folder, BIN)
		const places = [path.join(folder, 'node_modules'), path.dirname(bin), bin]
		return (
			existsSync(bin) &&
			(places.every(place => isTrusted(place, trusted)) || (own.has(folder) && isClosed(folder, trusted)))
		)
	})
	return found === undefined ? null : path.join(found, BIN)
}

function foldersUpFrom(folder) {
	const parent = path.dirname(folder)
	return parent === folder ? [folder] : [folder, ...foldersUpFrom(parent)]
}

/** The project, and what is around it up to the top of its git checkout, where a monorepo has its node_modules. */
function checkoutFolders(root) {
	const folders = foldersUpFrom(root)
	const top = folders.findIndex(folder => existsSync(path.join(folder, '.git')))
	return folders.slice(0, Math.max(top, 0) + 1)
}

/**
 * This user, root, and whoever can write to the project itself: they can already change what runs in it. The user's own
 * group isn't enough: on macOS, every user of the machine is in the same one. null on Windows, which has no such owners
 * and modes.
 */
function trustedWriters(root) {
	if (process.getuid === undefined) {
		return null
	}
	return new Set(['user 0', `user ${process.getuid()}`, ...writersOf(statSync(root))])
}

/**
 * Whether only trusted users can put something in this folder. A node_modules in it is then theirs, whatever its own
 * owner and mode are: that of a container's volume can belong to a third user, or be open to everyone.
 */
function isClosed(folder, trusted) {
	return writersOf(statSync(folder)).every(writer => writer !== 'others' && (trusted?.has(writer) ?? true))
}

/** Also looks at the owner of a link, who can point it at another place at any time. */
function isTrusted(file, trusted) {
	return (
		trusted === null ||
		[`user ${lstatSync(file).uid}`, ...writersOf(statSync(file))].every(writer => trusted.has(writer))
	)
}

function writersOf({ uid, gid, mode }) {
	return [`user ${uid}`, ...(mode & 0o020 ? [`group ${gid}`] : []), ...(mode & 0o002 ? ['others'] : [])]
}

/** Every file that isn't committed, with the time it was last written. Empty when there are none. */
function changes(root) {
	const git = (...args) => spawnSync('git', args, { cwd: root, encoding: 'utf8' }).stdout
	// git names files from the top of the repository, which can be above the project.
	const top = git('rev-parse', '--show-toplevel').trim()
	return git('status', '--porcelain', '--untracked-files=all', '--no-renames', '-z', '--', '.')
		.split('\0')
		.filter(entry => entry !== '')
		.map(entry => `${entry} ${statSync(path.join(top, entry.slice(3)), { throwIfNoEntry: false })?.mtimeMs}`)
		.join('\n')
}

/**
 * The folder of the newest Node that is new enough. Claude's own PATH may have an older one than the project, so this
 * looks where version managers and Homebrew put theirs.
 */
function findNode() {
	if (majorOf(process.version) >= NEEDED_NODE) {
		return path.dirname(process.execPath)
	}
	const newest = installedNodes()
		.filter(({ version, bin }) => majorOf(version) >= NEEDED_NODE && existsSync(path.join(bin, 'node')))
		.sort((a, b) => compareVersions(a.version, b.version))
		.at(-1)
	return newest === undefined ? null : newest.bin
}

/** Each manager keeps one folder per version, named after it, with node in a folder below it. */
function installedNodes() {
	const home = os.homedir()
	const env = process.env
	const fnm = env.FNM_DIR ?? [path.join(home, '.local/share/fnm'), path.join(home, 'Library/Application Support/fnm')]
	const places = [
		[path.join(env.NVM_DIR ?? path.join(home, '.nvm'), 'versions/node'), 'bin'],
		...[fnm].flat().map(folder => [path.join(folder, 'node-versions'), 'installation/bin']),
		[path.join(env.MISE_DATA_DIR ?? path.join(home, '.local/share/mise'), 'installs/node'), 'bin'],
		[path.join(env.ASDF_DATA_DIR ?? path.join(home, '.asdf'), 'installs/nodejs'), 'bin'],
		[path.join(env.VOLTA_HOME ?? path.join(home, '.volta'), 'tools/image/node'), 'bin'],
	]
	const managed = places.flatMap(([folder, below]) =>
		listed(folder).map(version => ({ version, bin: path.join(folder, version, below) })),
	)
	// Homebrew names a versioned Node node@24, in its opt folder.
	const brewed = ['/opt/homebrew/opt', '/usr/local/opt'].flatMap(folder =>
		listed(folder)
			.filter(name => /^node@\d+$/.test(name))
			.map(name => ({ version: name.slice('node@'.length), bin: path.join(folder, name, 'bin') })),
	)
	return [...managed, ...brewed]
}

function listed(folder) {
	return existsSync(folder) ? readdirSync(folder) : []
}

/** nvm and fnm name a version v24.1.0, the others 24.1.0, and Homebrew 24: compared by their numbers. */
function compareVersions(a, b) {
	const numbers = version => version.replace(/^v/, '').split('.').map(Number)
	const [left, right] = [numbers(a), numbers(b)]
	for (let at = 0; at < Math.max(left.length, right.length); at++) {
		const difference = (left[at] ?? 0) - (right[at] ?? 0)
		if (difference !== 0) {
			return difference
		}
	}
	return 0
}

function majorOf(version) {
	return Number(version.replace('v', '').split('.')[0])
}

/** The person sees this; Claude isn't stopped by it. */
function warn(problem) {
	return { systemMessage: `archkit could not check this project: ${problem}` }
}
