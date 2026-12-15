import { readFileSync } from 'node:fs'
import path from 'node:path'

import { expect, it } from 'vitest'
import { z } from 'zod'

import { checkFallowConfig } from '../fallowConfig.ts'

const templateSchema = z.looseObject({
	rules: z.record(z.string(), z.string()).optional(),
	boundaries: z.looseObject({
		zones: z.array(z.looseObject({ name: z.string() })),
		rules: z.array(z.looseObject({ from: z.string(), allow: z.array(z.string()) })),
	}),
})
type Template = z.infer<typeof templateSchema>

const read = (kind: string): unknown =>
	JSON.parse(readFileSync(path.resolve(import.meta.dirname, `../../../../templates/${kind}/.fallowrc.json`), 'utf8'))
const template = (kind: 'backend' | 'frontend'): Template => templateSchema.parse(read(kind))
const messages = (config: unknown) =>
	checkFallowConfig(config, 'backend', ['src/vendor/**']).map(({ message }) => message)
const withRules = (rules: Template['boundaries']['rules']) => {
	const config = template('backend')
	return { ...config, boundaries: { ...config.boundaries, rules } }
}

it.each(['backend', 'frontend'] as const)('accepts the %s template', kind => {
	expect(checkFallowConfig(template(kind), kind, [])).toEqual([])
})

it('accepts the template for contracts, which has no domains to protect', () => {
	expect(checkFallowConfig(read('contracts'), 'contracts', [])).toEqual([])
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
	expect(messages({ ...template('backend'), rules: { 'unused-files': 'warn' } })).toEqual([
		'The rule "unused-files" is lowered to "warn".',
	])
})

it.each([
	['a lower mutation score', { mutation: { minScore: 0 } }, '"mutation" changes a shared setting.'],
	[
		'a pattern as entry',
		{ entry: ['src/main.ts', 'src/**/*.ts'] },
		'The entry "src/**/*.ts" makes unused code look used.',
	],
	['excluded files', { ignorePatterns: ['src/domains/**'] }, 'It leaves out "src/domains/**".'],
	[
		'a second parent',
		{ extends: ['npm:archkit/configs/fallow.base.json', './x.json'] },
		'It does not extend only the shared config.',
	],
])('refuses %s', (_name, change, message) => {
	expect(messages({ ...template('backend'), ...change })).toEqual([message])
})

it('accepts a second program, named as a file', () => {
	expect(messages({ ...template('backend'), entry: ['src/main.ts', 'src/worker.ts'] })).toEqual([])
})

it('accepts generated code that archkit.json declares', () => {
	expect(messages({ ...template('backend'), ignorePatterns: ['src/vendor/**'] })).toEqual([])
})

it('reads every rule for the same zone', () => {
	const rules = [...template('backend').boundaries.rules, { from: 'domains', allow: ['app'] }]
	expect(messages(withRules(rules))).toEqual(['Domains are not isolated by default.'])
})

it('refuses to leave files outside every zone', () => {
	const config = template('backend')
	const boundaries = { ...config.boundaries, coverage: { requireAllFiles: true, allowUnmatched: ['src/**'] } }
	expect(messages({ ...config, boundaries })).toEqual(['Files outside every zone are not checked.'])
})
