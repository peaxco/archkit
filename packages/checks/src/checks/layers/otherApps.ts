import { existsSync, realpathSync } from 'node:fs'
import path from 'node:path'

import { hasConfig, loadConfig, placeOf } from '../../lib/config.ts'
import { isForTests } from '../../lib/project.ts'
import type { ImportedModule, ParsedFile } from '../../lib/ast.ts'
import type { Config, Place } from '../../lib/config.ts'
import type { Finding } from '../../lib/findings.ts'

import { createFinder } from './resolve.ts'

const ELSEWHERE = 'layers/library-runs-elsewhere'

type Text = Pick<Finding, 'rule' | 'message' | 'fix'>

/**
 * Another app of a monorepo is one "../" away, and Yarn also links it as a package. Its rules don't hold here, and its
 * server code could end up in a browser. Contracts are made for every app, and a library for the apps that run where it
 * does.
 */
export function createLeavingCheck(
	root: string,
	placeOfFile: (file: string) => Place | 'both',
	inStories: ReadonlySet<string>,
): (parsed: ParsedFile) => Finding[] {
	const realRoot = realpathSync(root)
	const find = createFinder(realRoot)
	const problemOf = (file: string, { specifier, kind }: ImportedModule): Text | null => {
		if (leavesProject(file, specifier)) {
			return outside(specifier)
		}
		if (specifier.startsWith('.') || specifier.startsWith('@/')) {
			return null
		}
		const owner = ownerOf(realRoot, specifier, find(file, specifier))
		if (owner === null || owner === realRoot) {
			return null
		}
		const problem = problemWith(specifier, loadConfig(owner), placeOfFile(file))
		return problem?.rule === ELSEWHERE && !runsWithLibrary(file, kind, inStories) ? null : problem
	}
	return ({ file, imports }) =>
		imports.flatMap(imported => {
			const text = problemOf(file, imported)
			return text === null ? [] : [{ ...text, file, line: imported.line }]
		})
}

/** A type is gone before anything runs, and tests and their helpers run in Node, unless a story uses them. */
function runsWithLibrary(file: string, kind: ImportedModule['kind'], inStories: ReadonlySet<string>): boolean {
	return kind !== 'type' && (!isForTests(file) || inStories.has(file))
}

function problemWith(specifier: string, other: Config, ownPlace: Place | 'both'): Text | null {
	if (other.kind !== 'contracts' && other.kind !== 'library') {
		return outside(specifier)
	}
	const place = placeOf(other)
	return place === 'anywhere' || ownPlace === 'both' || place === ownPlace
		? null
		: wrongPlace(specifier, place, ownPlace)
}

function outside(specifier: string): Text {
	return {
		rule: 'layers/outside-project',
		message: `${specifier} is outside this app or package.`,
		fix: 'Import a package by its name, never by its path. Schemas and error codes that both sides need go in packages/contracts, and code that several apps need in a library. Anything else stays in its own app.',
	}
}

const PLACES: Readonly<Record<Place, string>> = { anywhere: 'anywhere', server: 'on a server', browser: 'in a browser' }

function wrongPlace(specifier: string, theirs: Place, own: Place): Text {
	return {
		rule: ELSEWHERE,
		message: `${specifier} runs only ${PLACES[theirs]}, and this code runs ${PLACES[own]}.`,
		fix: 'Move the part that both can use into a library of its own with "runsIn": "anywhere".',
	}
}

/**
 * The checked project that an import leads to. A library whose build hasn't run has no file to find yet, so then its
 * folder is looked up by the name of the package.
 */
function ownerOf(root: string, specifier: string, found: string | null): string | null {
	return found === null ? linkedPackage(root, specifier) : projectOf(path.dirname(found))
}

function linkedPackage(root: string, specifier: string): string | null {
	const name = specifier
		.split('/')
		.slice(0, specifier.startsWith('@') ? 2 : 1)
		.join('/')
	for (let folder = root; ; folder = path.dirname(folder)) {
		const link = path.join(folder, 'node_modules', name)
		if (existsSync(link)) {
			const real = realpathSync(link)
			return !real.split(path.sep).includes('node_modules') && hasConfig(real) ? real : null
		}
		if (folder === path.dirname(folder)) {
			return null
		}
	}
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
