import { locate } from '../../lib/location.ts'
import type { Finding } from '../../lib/findings.ts'

import type { foldersFor } from './folders.ts'

type Folders = ReturnType<typeof foldersFor>

const CAMEL_CASE = /^[a-z][a-zA-Z0-9]*$/
const PASCAL_CASE = /^[A-Z][a-zA-Z0-9]*$/

/** shared: files in routes/ that several routes use, so they belong to no single one. */
export function checkDomains(
	files: readonly string[],
	folders: Folders,
	shared: ReadonlySet<string> = new Set(),
): Finding[] {
	return [
		...files.flatMap(file => checkPlacement(file, folders)),
		...checkDomainNames(files),
		...checkUnits(files, folders, shared),
	]
}

function checkPlacement(file: string, folders: Folders): Finding[] {
	const location = locate(file)
	const at = { file, line: 1 }
	if (location.kind === 'outside') {
		return checkOutside(file, folders)
	}
	if (location.kind === 'domainRoot') {
		if (location.name === 'index.ts') {
			return []
		}
		return [
			{
				...at,
				rule: 'structure/file-in-domain-root',
				message: `A domain's root holds only index.ts, constants.ts and folders, not ${location.name}.`,
				fix: `Move it into one of: ${folders.domain.join(', ')}.`,
			},
		]
	}
	if (location.folder === '__tests__' || folders.domain.includes(location.folder)) {
		return []
	}
	return [
		{
			...at,
			rule: 'structure/unknown-domain-folder',
			message: `"${location.folder}" is not an allowed domain folder.`,
			fix: `Use one of: ${folders.domain.join(', ')}.`,
		},
	]
}

function checkOutside(file: string, { domainOnly, source }: Folders): Finding[] {
	const [, folder = '', ...inside] = file.split('/')
	if (domainOnly.includes(folder) && inside.length > 0) {
		return [
			{
				rule: 'structure/layer-outside-domain',
				file,
				line: 1,
				message: `src/${folder} groups code by kind instead of by domain.`,
				fix: `Move it to src/domains/<domain>/${folder}/, or to src/utils if no domain owns it.`,
			},
		]
	}
	return isKnownSource(file, folder, source) ? [] : [unknownSource(file, folder)]
}

/** Styles, translations and type declarations are free: the list is for code. */
function isKnownSource(file: string, name: string, known: Folders['source']): boolean {
	return known === null || known.includes(name) || !/(?<!\.d)\.tsx?$/.test(file)
}

function unknownSource(file: string, name: string): Finding {
	return {
		rule: 'structure/unknown-source-folder',
		file,
		line: 1,
		message: `src/${name} is not a place for code in this kind of app.`,
		fix: 'Move it to the domain it belongs to, in src/domains/<domain>/. Code of the app itself goes in src/app, and technical code without a domain in src/lib/<topic>.',
	}
}

function checkDomainNames(files: readonly string[]): Finding[] {
	const domains = new Set<string>()
	for (const file of files) {
		const location = locate(file)
		if (location.kind !== 'outside') {
			domains.add(location.domain)
		}
	}
	return [...domains]
		.filter(domain => !CAMEL_CASE.test(domain))
		.map(domain => folderCase(`src/domains/${domain}`, 'camelCase'))
}

function checkUnits(files: readonly string[], folders: Folders, shared: ReadonlySet<string>): Finding[] {
	if (folders.units.length === 0) {
		return []
	}
	const inUnits = files.flatMap(file => {
		const location = locate(file)
		if (location.kind !== 'domainFolder' || !folders.units.includes(location.folder)) {
			return []
		}
		const [unit = '', ...inside] = location.rest
		const { domain, folder } = location
		return [{ file, folder, base: `src/domains/${domain}/${folder}`, unit, inside }]
	})
	const loose = inUnits.filter(
		({ file, unit, inside }) => inside.length === 0 && unit !== 'index.ts' && !shared.has(file),
	)
	const units = Map.groupBy(
		inUnits.filter(({ unit, inside }) => inside.length > 0 && unit !== '__tests__'),
		({ base, unit }) => `${base}/${unit}`,
	)
	return [
		...loose.map(({ file, base, folder }) => looseUnitFile(file, base, folder)),
		...[...units].flatMap(([unit, entries]) =>
			checkUnit(
				unit,
				entries.map(({ inside }) => inside.join('/')),
				entries[0]?.folder ?? '',
			),
		),
	]
}

const UNIT_NAMES: Readonly<Record<string, string>> = {
	features: 'feature',
	pages: 'page',
	routes: 'route',
	serverFunctions: 'server function',
}

function looseUnitFile(file: string, base: string, folder: string): Finding {
	const besides = folder === 'routes' ? 'plus index.ts and code that two or more routes import' : 'plus index.ts'
	return {
		rule: 'structure/loose-unit-file',
		file,
		line: 1,
		message: `${base} holds one folder per ${UNIT_NAMES[folder] ?? 'unit'}, ${besides}.`,
		fix: `Move this file into the folder it belongs to, such as ${base}/<name>/index.ts.`,
	}
}

/** What a folder of units holds are components, or functions. */
const COMPONENT_UNITS: ReadonlySet<string> = new Set(['features', 'pages'])

function checkUnit(unit: string, inside: readonly string[], folder: string): Finding[] {
	const findings: Finding[] = []
	const name = unit.split('/').at(-1) ?? ''
	if (!inside.some(file => /^index\.tsx?$/.test(file))) {
		findings.push({
			rule: 'structure/missing-unit-index',
			file: unit,
			line: 1,
			message: `${unit} has no index.ts.`,
			fix: 'Add index.ts that exports only what others may use.',
		})
	}
	if (!inside.some(file => /^__tests__\/.*\.(test|e2e)\.tsx?$/.test(file))) {
		findings.push({
			rule: 'structure/missing-unit-tests',
			file: unit,
			line: 1,
			message: `${unit} has no tests.`,
			fix: `Add ${unit}/__tests__/<behaviour>.test.ts.`,
		})
	}
	const isComponent = COMPONENT_UNITS.has(folder)
	const expected = isComponent ? PASCAL_CASE : CAMEL_CASE
	if (!expected.test(name)) {
		findings.push(folderCase(unit, isComponent ? 'PascalCase' : 'camelCase'))
	}
	return findings
}

function folderCase(folder: string, expected: string): Finding {
	return {
		rule: 'structure/folder-name',
		file: folder,
		line: 1,
		message: `Folder "${folder.split('/').at(-1)}" should be ${expected}.`,
		fix: `Rename it to ${expected}.`,
	}
}
