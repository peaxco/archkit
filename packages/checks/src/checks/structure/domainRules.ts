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
		const folder = file.split('/')[1] ?? ''
		if (!folders.domainOnly.includes(folder) || file.split('/').length < 3) {
			return []
		}
		return [
			{
				...at,
				rule: 'structure/layer-outside-domain',
				message: `src/${folder} groups code by kind instead of by domain.`,
				fix: `Move it to src/domains/<domain>/${folder}/, or to src/utils if no domain owns it.`,
			},
		]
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
	if (folders.units === '') {
		return []
	}
	const inUnits = files.flatMap(file => {
		const location = locate(file)
		if (location.kind !== 'domainFolder' || location.folder !== folders.units) {
			return []
		}
		const [unit = '', ...inside] = location.rest
		return [{ file, base: `src/domains/${location.domain}/${location.folder}`, unit, inside }]
	})
	const loose = inUnits.filter(
		({ file, unit, inside }) => inside.length === 0 && unit !== 'index.ts' && !shared.has(file),
	)
	const units = Map.groupBy(
		inUnits.filter(({ unit, inside }) => inside.length > 0 && unit !== '__tests__'),
		({ base, unit }) => `${base}/${unit}`,
	)
	return [
		...loose.map(({ file, base }) => looseUnitFile(file, base, folders.units)),
		...[...units].flatMap(([unit, entries]) =>
			checkUnit(
				unit,
				entries.map(({ inside }) => inside.join('/')),
				folders.units,
			),
		),
	]
}

function looseUnitFile(file: string, base: string, units: string): Finding {
	const besides = units === 'routes' ? 'plus index.ts and code that two or more routes import' : 'plus index.ts'
	return {
		rule: 'structure/loose-unit-file',
		file,
		line: 1,
		message: `${base} holds one folder per feature or route, ${besides}.`,
		fix: `Move this file into the folder it belongs to, such as ${base}/<name>/index.ts.`,
	}
}

function checkUnit(unit: string, inside: readonly string[], kind: string): Finding[] {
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
	const expected = kind === 'features' ? PASCAL_CASE : CAMEL_CASE
	if (!expected.test(name)) {
		findings.push(folderCase(unit, kind === 'features' ? 'PascalCase' : 'camelCase'))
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
