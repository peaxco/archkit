import { existsSync, realpathSync } from 'node:fs'
import path from 'node:path'

import { hasConfig, loadConfig } from '../../lib/config.ts'
import type { ParsedFile } from '../../lib/ast.ts'
import type { Finding } from '../../lib/findings.ts'

import { createFinder } from './resolve.ts'

/**
 * Another app of a monorepo is one "../" away, and Yarn also links it as a package. Its rules don't hold here, and its
 * server code could end up in a browser. Only packages/contracts is made for both.
 */
export function createLeavingCheck(root: string): (parsed: ParsedFile) => Finding[] {
	const realRoot = realpathSync(root)
	const find = createFinder(realRoot)
	const isOtherApp = (file: string, specifier: string) => {
		const found = specifier.startsWith('.') || specifier.startsWith('@/') ? null : find(file, specifier)
		const owner = found === null ? null : projectOf(path.dirname(found))
		return owner !== null && owner !== realRoot && loadConfig(owner).kind !== 'contracts'
	}
	return ({ file, imports }) =>
		imports
			.filter(({ specifier }) => leavesProject(file, specifier) || isOtherApp(file, specifier))
			.map(({ specifier, line }) => ({
				rule: 'layers/outside-project',
				file,
				line,
				message: `${specifier} is outside this app or package.`,
				fix: 'Put schemas and error codes that both sides need in packages/contracts. Anything else stays in its own app.',
			}))
}

function leavesProject(file: string, specifier: string): boolean {
	if (specifier.startsWith('@/')) {
		return path.posix.normalize(specifier.replace('@/', 'src/')).startsWith('..')
	}
	return specifier.startsWith('.') && path.posix.join(path.posix.dirname(file), specifier).startsWith('..')
}

/** The package a file belongs to, if archkit checks it. One with another stack has no archkit.json, and may be shared. */
function projectOf(folder: string): string | null {
	if (existsSync(path.join(folder, 'package.json'))) {
		return hasConfig(folder) ? folder : null
	}
	const parent = path.dirname(folder)
	return parent === folder ? null : projectOf(parent)
}
