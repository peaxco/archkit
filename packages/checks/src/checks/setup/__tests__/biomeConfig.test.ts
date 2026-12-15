import { readFileSync } from 'node:fs'
import path from 'node:path'

import { expect, it } from 'vitest'

import { checkBiomeConfig, checkSingleBiomeConfig } from '../biomeConfig.ts'

const TEMPLATE: unknown = JSON.parse(
	readFileSync(path.resolve(import.meta.dirname, '../../../../templates/repo/biome.json'), 'utf8'),
)
const GOOD = { root: true, extends: ['archkit/configs/biome.base.json'] }

const messages = (config: unknown) => checkBiomeConfig(config, ['src/vendor/**']).map(({ message }) => message)

it('accepts the template', () => {
	expect(messages(TEMPLATE)).toEqual([])
})

it('accepts extra rules, and generated code that archkit.json declares', () => {
	const linter = { rules: { suspicious: { noVar: 'error' } } }
	expect(messages({ ...GOOD, linter, files: { includes: ['!!src/vendor/**'] } })).toEqual([])
})

const rules = (change: object) => ({ ...GOOD, linter: { rules: change } })
const DISABLED = '"linter.enabled" switches checks off.'

it.each([
	['no shared config', { root: true }, 'It does not extend only the shared config.'],
	[
		'a second parent',
		{ ...GOOD, extends: [...GOOD.extends, './mine.json'] },
		'It does not extend only the shared config.',
	],
	['no linter', { ...GOOD, linter: { enabled: false } }, DISABLED],
	[
		'a rule switched off',
		rules({ suspicious: { noExplicitAny: 'off' } }),
		'"suspicious/noExplicitAny" is set to "off".',
	],
	[
		'a recommended rule as a warning',
		rules({ a11y: { useAltText: { level: 'warn' } } }),
		'"a11y/useAltText" is set to "warn".',
	],
	['a whole group switched off', rules({ suspicious: 'off' }), '"suspicious" is set to "off".'],
	[
		'a higher limit',
		rules({ style: { noExcessiveLinesPerFile: { level: 'error', options: { maxLines: 9000 } } } }),
		'"style/noExcessiveLinesPerFile" replaces the shared settings of that rule.',
	],
	[
		'a rule switched off for some files',
		{ ...GOOD, overrides: [{ includes: ['src/**'], linter: { rules: { style: { noEnum: 'off' } } } }] },
		'"style/noEnum" is set to "off".',
	],
	['an excluded folder', { ...GOOD, files: { includes: ['**', '!src/domains'] } }, 'It leaves out "src/domains".'],
	[
		'rules for only a few files',
		{ ...GOOD, linter: { includes: ['nothing/**'] } },
		'"linter.includes" changes a shared setting.',
	],
	[
		'a domain of rules switched off',
		{ ...GOOD, overrides: [{ includes: ['src/**'], linter: { domains: { react: 'none' } } }] },
		'"overrides[0].linter.domains" changes a shared setting.',
	],
	['another style', { ...GOOD, formatter: { lineWidth: 80 } }, '"formatter" changes a shared setting.'],
])('refuses %s', (_name, config, message) => {
	expect(messages(config)).toEqual([message])
})

it('refuses a second config, which could change the rules for its folder', () => {
	const files = ['biome.json', 'apps/api/biome.json', 'src/.biome.jsonc', 'src/biome.ts']
	expect(checkSingleBiomeConfig(files).map(({ file }) => file)).toEqual(['apps/api/biome.json', 'src/.biome.jsonc'])
})
