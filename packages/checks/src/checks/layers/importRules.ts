import { locate } from '../../lib/location.ts'
import { isStory } from '../../lib/project.ts'
import { foldersFor } from '../structure/folders.ts'
import type { ImportedModule } from '../../lib/ast.ts'
import type { Finding } from '../../lib/findings.ts'
import type { Location } from '../../lib/location.ts'

import { ACROSS_DOMAINS, MATRICES, PUBLIC_CODE } from './matrix.ts'

type Kind = keyof typeof MATRICES

type Edge = {
	readonly kind: Kind
	readonly file: string
	readonly target: string
	readonly imported: ImportedModule
}

type DomainLocation = Exclude<Location, { kind: 'outside' }>

export function checkImport(edge: Edge): Finding[] {
	const from = locate(edge.file)
	const to = locate(edge.target)
	if (to.kind === 'outside') {
		return checkTestingImport(edge)
	}
	return [...checkForTheApp(edge, to), ...checkDomainEdge(edge, from, to)]
}

/** The tests themselves don't get here: this check leaves them out. A library's stories are tests too, and may share helpers. */
function checkTestingImport(edge: Edge): Finding[] {
	const isForStory = edge.kind === 'library' && isStory(edge.file)
	if (!edge.target.startsWith('src/testing/') || edge.file.startsWith('src/testing/') || isForStory) {
		return []
	}
	return [
		finding(edge, {
			rule: 'layers/testing-in-production',
			message: 'src/testing is only for tests.',
			fix: 'Move what both need to src/utils or src/lib.',
		}),
	]
}

function checkDomainEdge(edge: Edge, from: Location, to: DomainLocation): Finding[] {
	if (from.kind === 'outside') {
		return []
	}
	if (from.domain !== to.domain) {
		return checkCrossDomain(edge, from, to)
	}
	if (from.kind === 'domainRoot') {
		return checkIndexImport(edge, to)
	}
	if (to.kind === 'domainRoot') {
		return []
	}
	if (from.folder === to.folder) {
		return checkSiblingUnit(edge, from, to)
	}
	const allowed = MATRICES[edge.kind][from.folder]
	if (allowed === undefined || allowed.includes(to.folder)) {
		return []
	}
	return [
		finding(edge, {
			rule: 'layers/direction',
			message: `${from.folder}/ may not import from ${to.folder}/.`,
			fix: `${from.folder}/ may use: ${allowed.join(', ') || 'nothing'}. Move the code down, or pass it in as an argument.`,
		}),
	]
}

/** index.ts describes the domain's types, so it may look at schemas and tables but not at internal types. */
function checkIndexImport(edge: Edge, to: DomainLocation): Finding[] {
	if (to.kind !== 'domainFolder' || to.folder !== 'types') {
		return []
	}
	return [
		finding(edge, {
			rule: 'layers/domain-type-in-types-folder',
			message: 'A domain type is defined in types/, which is for internal types only.',
			fix: 'Define the type in index.ts itself.',
		}),
	]
}

function checkCrossDomain(edge: Edge, from: DomainLocation, to: DomainLocation): Finding[] {
	if (edge.imported.kind === 'type' || mayUseCode(edge.kind, from, to)) {
		return []
	}
	if (isSharedSchema(to) && mayUseSchemas(edge.kind, from)) {
		return []
	}
	return [finding(edge, crossDomainCode(edge.kind, to))]
}

/** A folder that nobody makes public is left to fallow's boundaries, which name the file. */
function mayUseCode(kind: Kind, from: DomainLocation, to: DomainLocation): boolean {
	const allowed = from.kind === 'domainFolder' ? ACROSS_DOMAINS[kind][from.folder] : undefined
	if (allowed === undefined) {
		return false
	}
	return to.kind !== 'domainFolder' || allowed.includes(to.folder) || !PUBLIC_CODE[kind].includes(to.folder)
}

function crossDomainCode(kind: Kind, to: DomainLocation): Pick<Finding, 'rule' | 'message' | 'fix'> {
	const wanted = to.kind === 'domainFolder' && PUBLIC_CODE[kind].includes(to.folder) ? to.folder : null
	const users = Object.entries(ACROSS_DOMAINS[kind])
		.filter(([, allowed]) => wanted === null || allowed.includes(wanted))
		.map(([folder]) => `${folder}/`)
	const what = Object.keys(ACROSS_DOMAINS[kind]).length > 1 && wanted !== null ? `another domain's ${wanted}` : null
	return {
		rule: 'layers/cross-domain-code',
		message: `Only ${users.join(' and ')} may use ${what ?? "another domain's code"}, except for the schemas in its schemas/index.ts.`,
		fix: `Call it from ${users.join(' or ')} and pass the result down, or import just a type.`,
	}
}

/** A schema is a description, not behaviour, so a second copy of it is worse than a shared one. */
function isSharedSchema(to: DomainLocation): boolean {
	return to.kind === 'domainFolder' && to.folder === 'schemas' && to.rest.join('/') === 'index.ts'
}

/** Who may use the schemas of their own domain may use a shared one. */
function mayUseSchemas(kind: Kind, from: DomainLocation): boolean {
	if (from.kind !== 'domainFolder') {
		return false
	}
	return from.folder === 'schemas' || (MATRICES[kind][from.folder]?.includes('schemas') ?? false)
}

function checkSiblingUnit(edge: Edge, from: DomainLocation, to: DomainLocation): Finding[] {
	if (from.kind !== 'domainFolder' || to.kind !== 'domainFolder') {
		return []
	}
	if (!foldersFor(edge.kind).units.includes(from.folder)) {
		return []
	}
	const [fromUnit, ...fromInside] = from.rest
	const [toUnit, ...toInside] = to.rest
	const isSameUnit = fromUnit === toUnit || toInside.length === 0
	if (isSameUnit || /^index\.tsx?$/.test(toInside.join('/'))) {
		return []
	}
	const importer = fromInside.length === 0 ? `${from.folder}/index.ts` : `${fromUnit}`
	return [
		finding(edge, {
			rule: 'layers/unit-internals',
			message: `${importer} reaches into the inside of ${toUnit}.`,
			fix: `Import from ${from.folder}/${toUnit}/index.ts.`,
		}),
	]
}

/** The app mounts these. Other domains use what lies below them. */
const FOR_THE_APP: Readonly<Record<string, string>> = { routes: 'actions', pages: 'features' }

function checkForTheApp(edge: Edge, to: DomainLocation): Finding[] {
	const instead = to.kind === 'domainFolder' ? FOR_THE_APP[to.folder] : undefined
	const from = locate(edge.file)
	if (to.kind !== 'domainFolder' || instead === undefined || from.kind === 'outside' || from.domain === to.domain) {
		return []
	}
	return [
		finding(edge, {
			rule: `layers/${to.folder}-are-for-the-app`,
			message: `A domain may not use another domain's ${to.folder}.`,
			fix: `Import the ${instead.slice(0, -1)} from src/domains/${to.domain}/${instead}/index.ts.`,
		}),
	]
}

function finding(edge: Edge, text: Pick<Finding, 'rule' | 'message' | 'fix'>): Finding {
	return { ...text, file: edge.file, line: edge.imported.line }
}
