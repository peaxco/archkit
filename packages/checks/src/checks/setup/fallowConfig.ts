import { isDeepStrictEqual } from 'node:util'

import { z } from 'zod'

import {
	absentFrom,
	describeAbsent,
	FALLOW_SOURCES,
	LIBRARY_DOMAINS,
	orSync,
	sharedFallow,
} from '../../lib/sharedConfigs.ts'
import type { ProjectKind } from '../../lib/config.ts'
import type { Finding } from '../../lib/findings.ts'
import type { Part } from '../../lib/sharedConfigs.ts'

const fallowSchema = z.looseObject({
	entry: z.array(z.string()).default([]),
	ignorePatterns: z.array(z.string()).default([]),
	rules: z.record(z.string(), z.string()).default({}),
	overrides: z
		.array(
			z.looseObject({
				files: z.array(z.string()).default([]),
				rules: z.record(z.string(), z.string()).default({}),
			}),
		)
		.default([]),
	boundaries: z
		.looseObject({
			zones: z
				.array(
					z.looseObject({
						name: z.string(),
						autoDiscover: z.array(z.string()).optional(),
						publicFiles: z.array(z.string()).optional(),
					}),
				)
				.default([]),
			rules: z.array(z.looseObject({ from: z.string(), allow: z.array(z.string()).default([]) })).default([]),
			coverage: z
				.looseObject({
					requireAllFiles: z.boolean().default(false),
					allowUnmatched: z.array(z.string()).default([]),
				})
				.optional(),
		})
		.optional(),
})

type FallowConfig = z.infer<typeof fallowSchema>
type Boundaries = NonNullable<FallowConfig['boundaries']>

const FILE = '.fallowrc.json'

/** Everything else must be archkit's, exactly: a mutation score of 0 or a higher complexity would hide problems quietly. */
export const FALLOW_OWN_SETTINGS = new Set([
	'$schema',
	'boundaries',
	'entry',
	'ignoreDependencies',
	'ignorePatterns',
	'overrides',
	'rules',
])
/**
 * Tooling around the app: configs, the page Vite starts from, and scripts such as the one for screenshots, in
 * folders of their own too. "scripts/*" is what archkit 0.2.3 and older wrote.
 */
const OUTSIDE_ZONES = new Set(['*.config.*', 'index.html', 'scripts/*', 'scripts/**'])

/** Code that is started or used from outside. Any other pattern would make fallow take unused code for used. */
const ENTRY_PATTERNS = new Set(['src/**/__tests__/*.e2e.ts', 'src/domains/*/{schemas,errors}/*.ts'])
const ONE_FILE = /^[^*?[\]{}!]+\.\w+$/

const PUBLIC_FILES = {
	backend: ['index.ts', 'actions/index.ts', 'routes/index.ts', 'schemas/index.ts'],
	frontend: ['index.ts', 'features/index.ts', 'schemas/index.ts'],
	waku: [
		...['index.ts', 'actions/index.ts', 'features/index.ts', 'schemas/index.ts'],
		...['pages/index.ts', 'routes/index.ts'],
	],
	library: ['index.ts', 'actions/index.ts', 'schemas/index.ts'],
} as const

/**
 * A project lists its own domain rules, and fallow then drops the shared ones. Without the "domains" rule every
 * unlisted domain could import anything, with no warning, so the rule's presence is checked here.
 */
export function checkFallowConfig(
	raw: unknown,
	kind: ProjectKind,
	exempt: readonly string[],
	parts: readonly Part[],
): Finding[] {
	const parsed = fallowSchema.safeParse(raw)
	if (!parsed.success) {
		return [
			problem(
				`${FILE} has an unexpected shape: ${z.prettifyError(parsed.error)}`,
				'Compare it with the archkit template.',
			),
		]
	}
	const config = parsed.data
	if ('extends' in config) {
		return [
			problem(
				'It takes settings from another config.',
				"Write archkit's settings into it, as archkit init does.",
			),
		]
	}
	const shared = fallowSchema.parse(sharedFallow(parts))
	return [
		...checkShared(config, shared),
		...checkSettings(config, shared),
		...checkEntries(config),
		...checkOverrides(config, shared),
		...checkIgnored(config, exempt, shared),
		...checkLevels(config, shared),
		...(kind === 'backend' || kind === 'frontend' || kind === 'waku'
			? checkBoundaries(config.boundaries, PUBLIC_FILES[kind], 'the archkit template')
			: []),
	]
}

/** A library may do without domains. Once it has some, nothing but these settings keeps them apart. */
export function checkLibraryDomains(raw: unknown): Finding[] {
	const parsed = fallowSchema.safeParse(raw)
	// checkFallowConfig reports one with another shape.
	return parsed.success
		? checkBoundaries(parsed.data.boundaries, PUBLIC_FILES.library, `node_modules/@peax/archkit/${LIBRARY_DOMAINS}`)
		: []
}

/** archkit's settings are all there: the shared ones unchanged, the lists the project may grow with every item. */
function checkShared(config: FallowConfig, shared: FallowConfig): Finding[] {
	const isOwn = (at: string) => FALLOW_OWN_SETTINGS.has(at.split('.')[0] ?? '')
	return absentFrom(shared, config)
		.filter(absent => isOwn(absent.path))
		.map(absent => {
			const { message, fix } = describeAbsent(absent, FALLOW_SOURCES)
			return problem(message, fix)
		})
}

function checkSettings(config: FallowConfig, shared: FallowConfig): Finding[] {
	const keys = new Set([...Object.keys(config), ...Object.keys(shared)])
	const copy = orSync(`Set it as node_modules/@peax/archkit/${FALLOW_SOURCES} has it.`)
	return [...keys]
		.filter(key => !FALLOW_OWN_SETTINGS.has(key) && !isDeepStrictEqual(config[key], shared[key]))
		.map(key => {
			if (!(key in shared)) {
				return problem(`"${key}" is not a setting of archkit's.`, `Remove it from ${FILE}.`)
			}
			return problem(key in config ? `"${key}" changes a shared setting.` : `"${key}" is missing.`, copy)
		})
}

function checkEntries({ entry }: FallowConfig): Finding[] {
	return entry
		.filter(one => !ONE_FILE.test(one) && !ENTRY_PATTERNS.has(one))
		.map(one =>
			problem(`The entry "${one}" makes unused code look used.`, 'Name each file that something outside starts.'),
		)
}

/**
 * archkit's overrides are all there (checkShared). A project may add its own only to leave a file that something outside
 * starts, one it lists in entry, out of the coverage gaps: no test should start a server or a worker.
 */
function checkOverrides({ overrides, entry }: FallowConfig, shared: FallowConfig): Finding[] {
	const isStartup = (file: string) => entry.includes(file)
	return overrides
		.filter(one => !shared.overrides.some(own => isDeepStrictEqual(own, one)))
		.filter(
			({ files, rules, ...rest }) =>
				Object.keys(rest).length > 0 ||
				!isDeepStrictEqual(rules, { 'coverage-gaps': 'off' }) ||
				files.length === 0 ||
				!files.every(isStartup),
		)
		.map(({ files }) =>
			problem(
				`The override for ${JSON.stringify(files)} changes more than archkit allows.`,
				'Your own overrides may only set "coverage-gaps" to "off" for files that are also in "entry".',
			),
		)
}

function checkIgnored({ ignorePatterns }: FallowConfig, exempt: readonly string[], shared: FallowConfig): Finding[] {
	return ignorePatterns
		.filter(glob => !exempt.includes(glob) && !shared.ignorePatterns.includes(glob))
		.map(glob =>
			problem(
				`It leaves out "${glob}".`,
				'Only generated code is exempt. Add the same path to extraGenerated in archkit.json, with a reason.',
			),
		)
}

function checkLevels({ rules }: FallowConfig, shared: FallowConfig): Finding[] {
	return (
		Object.entries(rules)
			// archkit's own rules are compared in checkShared.
			.filter(([rule, level]) => level !== 'error' && !(rule in shared.rules))
			.map(([rule, level]) =>
				problem(
					`The rule "${rule}" is lowered to "${level}".`,
					'Remove it, or suppress single findings with a reason.',
				),
			)
	)
}

function checkBoundaries(
	boundaries: Boundaries | undefined,
	publicFiles: readonly string[],
	source: string,
): Finding[] {
	if (boundaries === undefined) {
		return [problem('It has no boundaries.', orSync(`Copy "boundaries" from ${source}.`))]
	}
	const isCovered =
		boundaries.coverage?.requireAllFiles === true &&
		boundaries.coverage.allowUnmatched.every(glob => OUTSIDE_ZONES.has(glob))
	return [
		...checkDomainZone(boundaries, publicFiles),
		...checkDefaultRules(boundaries),
		...boundaries.rules
			.filter(isTooWide)
			.map(({ from }) =>
				problem(
					`"${from}" may import every domain or the app.`,
					'List each domain it needs, such as "domains/user".',
				),
			),
		...(isCovered
			? []
			: [
					problem(
						'Files outside every zone are not checked.',
						'Set "coverage": { "requireAllFiles": true, "allowUnmatched": ["*.config.*"] }.',
					),
				]),
	]
}

function checkDomainZone({ zones }: Boundaries, publicFiles: readonly string[]): Finding[] {
	const domains = zones.find(zone => zone.name === 'domains')
	const isDiscovered = domains?.autoDiscover?.includes('src/domains') ?? false
	if (isDiscovered && hasSameItems(domains?.publicFiles, publicFiles)) {
		return []
	}
	return [
		problem(
			'The "domains" zone does not protect the inside of each domain.',
			`Set autoDiscover to ["src/domains"] and publicFiles to ${JSON.stringify(publicFiles)}.`,
		),
	]
}

function checkDefaultRules({ rules }: Boundaries): Finding[] {
	// The same zone can be listed twice.
	const allowed = (zone: string) => rules.filter(({ from }) => from === zone).flatMap(({ allow }) => allow)
	const findings: Finding[] = []
	if (!hasSameItems(allowed('domains'), ['shared', 'testing'])) {
		findings.push(
			problem(
				'Domains are not isolated by default.',
				'Add the rule { "from": "domains", "allow": ["shared", "testing"] }.',
			),
		)
	}
	if (!hasSameItems(allowed('shared'), ['testing'])) {
		findings.push(
			problem('Shared folders may import domains.', 'Add the rule { "from": "shared", "allow": ["testing"] }.'),
		)
	}
	return findings
}

function isTooWide({ from, allow }: Boundaries['rules'][number]): boolean {
	return from.startsWith('domains/') && allow.some(zone => zone === 'domains' || zone === 'app')
}

function hasSameItems(actual: readonly string[] | undefined, expected: readonly string[]): boolean {
	return [...(actual ?? [])].sort().join() === [...expected].sort().join()
}

function problem(message: string, fix: string): Finding {
	return { rule: 'setup/fallow', file: FILE, line: 1, message, fix }
}
