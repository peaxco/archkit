import { z } from 'zod'

import type { ProjectKind } from '../../lib/config.ts'
import type { Finding } from '../../lib/findings.ts'

const fallowSchema = z.looseObject({
	extends: z.array(z.string()).default([]),
	entry: z.array(z.string()).default([]),
	ignorePatterns: z.array(z.string()).default([]),
	rules: z.record(z.string(), z.string()).default({}),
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
const BASE = 'npm:archkit/configs/fallow.base.json'

/** Everything else is shared: a mutation score of 0 or a higher complexity would hide problems quietly. */
const OWN_SETTINGS = new Set([
	'$schema',
	'boundaries',
	'entry',
	'extends',
	'ignoreDependencies',
	'ignorePatterns',
	'rules',
])
const OUTSIDE_ZONES = new Set(['*.config.*', 'index.html'])

/** Code that is started or used from outside. Any other pattern would make fallow take unused code for used. */
const ENTRY_PATTERNS = new Set(['src/**/__tests__/*.e2e.ts', 'src/domains/*/{schemas,errors}/*.ts'])
const ONE_FILE = /^[^*?[\]{}!]+\.\w+$/

const PUBLIC_FILES = {
	backend: ['index.ts', 'actions/index.ts', 'routes/index.ts'],
	frontend: ['index.ts', 'features/index.ts'],
} as const

/**
 * A project lists its own domain rules, and fallow then drops the shared ones. Without the "domains" rule every
 * unlisted domain could import anything, with no warning, so the rule's presence is checked here.
 */
export function checkFallowConfig(raw: unknown, kind: ProjectKind, exempt: readonly string[]): Finding[] {
	const parsed = fallowSchema.safeParse(raw)
	if (!parsed.success)
		return [
			problem(
				`${FILE} has an unexpected shape: ${z.prettifyError(parsed.error)}`,
				'Compare it with the archkit template.',
			),
		]
	const config = parsed.data
	return [
		...(config.extends.join() === BASE
			? []
			: [problem('It does not extend only the shared config.', `Write "extends": ["${BASE}"].`)]),
		...checkSettings(config),
		...checkEntries(config),
		...checkIgnored(config, exempt),
		...checkLevels(config),
		...(kind === 'backend' || kind === 'frontend' ? checkBoundaries(config.boundaries, PUBLIC_FILES[kind]) : []),
	]
}

function checkSettings(config: FallowConfig): Finding[] {
	return Object.keys(config)
		.filter(key => !OWN_SETTINGS.has(key))
		.map(key => problem(`"${key}" changes a shared setting.`, `Remove it from ${FILE}.`))
}

function checkEntries({ entry }: FallowConfig): Finding[] {
	return entry
		.filter(one => !ONE_FILE.test(one) && !ENTRY_PATTERNS.has(one))
		.map(one =>
			problem(`The entry "${one}" makes unused code look used.`, 'Name each file that something outside starts.'),
		)
}

function checkIgnored({ ignorePatterns }: FallowConfig, exempt: readonly string[]): Finding[] {
	return ignorePatterns
		.filter(glob => !exempt.includes(glob))
		.map(glob =>
			problem(
				`It leaves out "${glob}".`,
				'Only generated code is exempt. Add the same path to extraGenerated in archkit.json, with a reason.',
			),
		)
}

function checkLevels({ rules }: FallowConfig): Finding[] {
	return Object.entries(rules)
		.filter(([, level]) => level !== 'error')
		.map(([rule, level]) =>
			problem(
				`The rule "${rule}" is lowered to "${level}".`,
				'Remove it, or suppress single findings with a reason.',
			),
		)
}

function checkBoundaries(boundaries: Boundaries | undefined, publicFiles: readonly string[]): Finding[] {
	if (boundaries === undefined)
		return [problem('It has no boundaries.', 'Copy "boundaries" from the archkit template.')]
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
	if (isDiscovered && hasSameItems(domains?.publicFiles, publicFiles)) return []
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
