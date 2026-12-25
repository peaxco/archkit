import { readFileSync } from 'node:fs'
import path from 'node:path'

import { expect, it } from 'vitest'
import { z } from 'zod'

import { inlineConfigs } from '../../../commands/inlineConfigs.ts'
import { run } from '../../../lib/run.ts'
import { partsOf } from '../../../lib/sharedConfigs.ts'
import { createLibrary } from '../../../testing/createLibrary.ts'
import { checkFallowConfig, checkLibraryDomains } from '../fallowConfig.ts'
import type { Part } from '../../../lib/sharedConfigs.ts'

const templateSchema = z.looseObject({
	rules: z.record(z.string(), z.string()),
	ignorePatterns: z.array(z.string()),
	overrides: z.array(z.looseObject({})),
	boundaries: z.looseObject({
		zones: z.array(z.looseObject({ name: z.string() })),
		rules: z.array(z.looseObject({ from: z.string(), allow: z.array(z.string()) })),
	}),
})
type Template = z.infer<typeof templateSchema>

/** The template, as init writes it into a project. */
const read = (kind: string, parts: readonly Part[] = partsOf({ kind })): unknown => {
	const text = readFileSync(path.resolve(import.meta.dirname, `../../../../templates/${kind}/.fallowrc.json`), 'utf8')
	const plan = inlineConfigs(new Map([['.fallowrc.json', text]]), () => parts)
	return JSON.parse(plan.get('.fallowrc.json') ?? '')
}
const template = (kind: 'backend' | 'frontend'): Template => templateSchema.parse(read(kind))
const messages = (config: unknown) =>
	checkFallowConfig(config, 'backend', ['src/vendor/**'], ['backend']).map(({ message }) => message)
const withRules = (rules: Template['boundaries']['rules']) => {
	const config = template('backend')
	return { ...config, boundaries: { ...config.boundaries, rules } }
}

it.each(['backend', 'frontend'] as const)('accepts the %s template', kind => {
	expect(checkFallowConfig(template(kind), kind, [], partsOf({ kind }))).toEqual([])
})

const DATABASE = ['backend', 'database'] as const

it("wants the database's settings exactly in a backend with a database", () => {
	expect(checkFallowConfig(read('backend', DATABASE), 'backend', [], DATABASE)).toEqual([])
	const without = checkFallowConfig(read('backend'), 'backend', [], DATABASE).map(({ message }) => message)
	expect(without).toContain('"mutation" changes a shared setting.')
	const extra = checkFallowConfig(read('backend', DATABASE), 'backend', [], ['backend']).map(({ message }) => message)
	expect(extra).toContain('"mutation" changes a shared setting.')
})

it('wants of a Waku app the settings of a server, its own, and all public files of its domains', () => {
	const parts = partsOf({ kind: 'waku', database: false })
	const found = checkFallowConfig(read('backend'), 'waku', [], parts).map(({ message }) => message)
	expect(found).toEqual([
		'"rules.unused-component-props" is not archkit\'s setting.',
		'"overrides" lacks an item of archkit\'s settings.',
		'The "domains" zone does not protect the inside of each domain.',
	])
})

it('accepts the template for contracts, which has no domains to protect', () => {
	expect(checkFallowConfig(read('contracts'), 'contracts', [], [])).toEqual([])
})

const LIBRARY_ZONES = path.resolve(import.meta.dirname, '../../../../configs/fallow.library-domains.json')

it('lets the tests in src/__tests__ use what they test once a library has domains, and shared code still not', () => {
	const { root } = createLibrary({
		'.fallowrc.json': readFileSync(LIBRARY_ZONES, 'utf8'),
		'src/index.ts': "export { tax } from './domains/tax/actions/index.ts'",
		'src/domains/tax/actions/index.ts': 'export const tax = 1',
		'src/clamp.ts': 'export const clamp = 1',
		'src/__tests__/clamp.test.ts':
			"import { clamp } from '../clamp.ts'\nimport { tax } from '../index.ts'\nclamp + tax",
		'src/money/price.ts': "import { clamp } from '../clamp.ts'\nexport const price = clamp",
	})
	// The real fallow: which zone wins for a file is the point here.
	const result = run(root, 'fallow', ['--format', 'compact', '--quiet'])
	const output = result.status === 'finished' ? result.stdout : ''
	expect(output.match(/^boundary-violation:.*$/gm)).toEqual([
		expect.stringContaining('src/money/price.ts -> src/clamp.ts'),
	])
})

it("wants a library's domains kept apart, as archkit's config does it", () => {
	expect(checkLibraryDomains(JSON.parse(readFileSync(LIBRARY_ZONES, 'utf8')))).toEqual([])
	expect(checkLibraryDomains({}).map(({ message }) => message)).toEqual(['It has no boundaries.'])
})

it('accepts a declared dependency between two domains', () => {
	const rules = [
		...template('backend').boundaries.rules,
		{ from: 'domains/billing', allow: ['shared', 'testing', 'domains/user'] },
	]
	expect(messages(withRules(rules))).toEqual([])
})

it('notices that listing one domain dropped the isolation of all others', () => {
	const rules = [{ from: 'domains/billing', allow: ['domains/user'] }]
	expect(messages(withRules(rules))).toEqual([
		'Domains are not isolated by default.',
		'Shared folders may import domains.',
	])
})

it('refuses a domain that may import everything', () => {
	const rules = [...template('backend').boundaries.rules, { from: 'domains/billing', allow: ['domains'] }]
	expect(messages(withRules(rules))).toEqual(['"domains/billing" may import every domain or the app.'])
})

it('refuses a rule that was turned down', () => {
	const config = template('backend')
	expect(messages({ ...config, rules: { ...config.rules, 'unused-files': 'warn' } })).toEqual([
		'The rule "unused-files" is lowered to "warn".',
	])
})

it.each([
	['a lower mutation score', { mutation: { minScore: 0 } }, '"mutation" changes a shared setting.'],
	[
		'a pattern as entry',
		{ entry: ['src/server.ts', 'src/**/*.ts'] },
		'The entry "src/**/*.ts" makes unused code look used.',
	],
	[
		'excluded files',
		{ ignorePatterns: [...template('backend').ignorePatterns, 'src/domains/**'] },
		'It leaves out "src/domains/**".',
	],
	['settings from another config', { extends: ['./x.json'] }, 'It takes settings from another config.'],
	[
		'a shared rule turned off',
		{ rules: { ...template('backend').rules, 'policy-violation': 'off' } },
		'"rules.policy-violation" is not archkit\'s setting.',
	],
])('refuses %s', (_name, change, message) => {
	expect(messages({ ...template('backend'), ...change })).toEqual([message])
})

it('accepts a second program, named as a file', () => {
	expect(messages({ ...template('backend'), entry: ['src/server.ts', 'src/worker.ts'] })).toEqual([])
})

const startupOverride = (files: string[], rules: object = { 'coverage-gaps': 'off' }) => {
	const config = template('backend')
	return { ...config, entry: ['src/server.ts', 'src/worker.ts'], overrides: [...config.overrides, { files, rules }] }
}

it('accepts a second program left out of the coverage gaps', () => {
	expect(messages(startupOverride(['src/worker.ts']))).toEqual([])
})

it.each([
	['a file that nothing outside starts', ['src/lib/a.ts'], { 'coverage-gaps': 'off' }],
	['another rule', ['src/worker.ts'], { 'coverage-gaps': 'off', 'unused-exports': 'off' }],
	['a pattern', ['src/**'], { 'coverage-gaps': 'off' }],
])('refuses an own override of %s', (_name, files, rules) => {
	expect(messages(startupOverride(files, rules))).toEqual([
		`The override for ${JSON.stringify(files)} changes more than archkit allows.`,
	])
})

it("names an override of archkit's that is missing", () => {
	expect(messages({ ...template('backend'), overrides: [] })).toEqual([
		expect.stringMatching(/^"overrides" lacks an item of archkit's settings/),
		expect.stringMatching(/^"overrides" lacks an item of archkit's settings/),
	])
})

it('accepts generated code that archkit.json declares', () => {
	const ignorePatterns = [...template('backend').ignorePatterns, 'src/vendor/**']
	expect(messages({ ...template('backend'), ignorePatterns })).toEqual([])
})

it('names a shared setting that is missing', () => {
	const { health: _health, ...config } = template('backend')
	expect(messages(config)).toEqual(['"health" is missing.'])
})

it('reads every rule for the same zone', () => {
	const rules = [...template('backend').boundaries.rules, { from: 'domains', allow: ['app'] }]
	expect(messages(withRules(rules))).toEqual(['Domains are not isolated by default.'])
})

it('accepts scripts left outside every zone, also as written by older templates', () => {
	const config = template('backend')
	const boundaries = { ...config.boundaries, coverage: { requireAllFiles: true, allowUnmatched: ['scripts/*'] } }
	expect(messages({ ...config, boundaries })).toEqual([])
})

it('refuses to leave files outside every zone', () => {
	const config = template('backend')
	const boundaries = { ...config.boundaries, coverage: { requireAllFiles: true, allowUnmatched: ['src/**'] } }
	expect(messages({ ...config, boundaries })).toEqual(['Files outside every zone are not checked.'])
})
