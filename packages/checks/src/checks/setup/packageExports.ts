import { z } from 'zod'

import { publicFiles } from '../../lib/publicFiles.ts'
import type { Finding } from '../../lib/findings.ts'
import type { Project } from '../../lib/project.ts'

const FILE = 'package.json'

const EXPORTS_FIX =
	'Name each public file, as in "exports": { ".": "./src/index.ts" }. Everything else then stays private. ' +
	'A library with only commands has "exports": {} and names them in "bin".'
const BIN_FIX = 'Name the file of each command, as in "bin": { "acme-build": "./scripts/build.ts" }.'

const manifestSchema = z.looseObject({ exports: z.json().optional(), bin: z.json().optional() })

/**
 * What a library names in "exports" is all that others may use. Without it, they can import any file it has. A library of
 * commands gives others nothing to import: "exports" is {}, and "bin" names what it has.
 */
export function checkPackageExports({ root, files }: Project, manifest: unknown): Finding[] {
	const parsed = manifestSchema.safeParse(manifest)
	if (!parsed.success) {
		// checkManifest reports a package.json that can't be read.
		return []
	}
	const { exports, bin } = parsed.data
	if (exports === undefined) {
		return [finding('It has no "exports", so others can import any file of this library.')]
	}
	const targets = targetsOf(exports)
	const gone = targets.filter(target => isSource(target) && !files.includes(target.slice('./'.length)))
	if (gone.length > 0) {
		return gone.map(target => finding(`"exports" names ${target}, and there is no such file.`))
	}
	const commands = targetsOf(bin ?? null)
	if (targets.length === 0 && commands.length > 0) {
		return commands
			.filter(target => isTypeScript(target) && !files.includes(target.replace(/^\.\//, '')))
			.map(target => finding(`"bin" names ${target}, and there is no such file.`, BIN_FIX))
	}
	const named = publicFiles(root)
	const leadsNowhere = named !== null && ![...named].some(file => file.startsWith('src/'))
	return leadsNowhere ? [finding('"exports" leads to no file in src/.')] : []
}

/** Every path in it, whatever conditions and names are around them. */
function targetsOf(exports: z.infer<ReturnType<typeof z.json>>): string[] {
	if (typeof exports === 'string') {
		return [exports]
	}
	return exports !== null && typeof exports === 'object' ? Object.values(exports).flatMap(targetsOf) : []
}

/** A command that runs as it is written. One that a build writes to dist/ is JavaScript, and may not be there yet. */
function isTypeScript(target: string): boolean {
	return /\.[cm]?ts$/.test(target)
}

/** One file of src/. A pattern, and what a build writes to dist/, can't be looked up here. */
function isSource(target: string): boolean {
	return target.startsWith('./src/') && !target.includes('*')
}

function finding(message: string, fix = EXPORTS_FIX): Finding {
	return {
		rule: 'setup/package-exports',
		file: FILE,
		line: 1,
		message,
		fix,
	}
}
