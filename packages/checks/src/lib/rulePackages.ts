import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { isCheckout } from './workspace.ts'
import type { Config } from './config.ts'

/** What a package ships beside its package.json, for the projects that name it in rulesFrom. */
export const RULES_FILE = 'archkit.rules.json'

/** The packages whose rules this project takes. Contracts and the root of a monorepo take none. */
export function rulePackages(config: Config): string[] {
	return 'rulesFrom' in config ? [...new Set(config.rulesFrom)] : []
}

/**
 * The folder of an installed package, or null. It never looks outside the git checkout: a worktree inside a project would
 * otherwise get the rules of that project's own checkout.
 */
export function packageFolder(root: string, name: string): string | null {
	for (let folder = root; ; folder = path.dirname(folder)) {
		const found = path.join(folder, 'node_modules', name)
		if (existsSync(path.join(found, 'package.json'))) {
			return found
		}
		if (isCheckout(folder) || folder === path.dirname(folder)) {
			return null
		}
	}
}

/**
 * All that these packages say to the project: their rules, and their package.json for the version and the exports. git
 * doesn't see when yarn install changes them.
 */
export function rulePackageTexts(root: string, config: Config): string[] {
	return rulePackages(config).map(name => {
		const folder = packageFolder(root, name)
		const texts = [RULES_FILE, 'package.json'].map(file =>
			folder === null ? null : textOf(path.join(folder, file)),
		)
		return JSON.stringify([name, ...texts])
	})
}

/** Null when there is no such file. */
export function textOf(file: string): string | null {
	return existsSync(file) ? readFileSync(file, 'utf8') : null
}
