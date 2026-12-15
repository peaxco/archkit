import { readFileSync } from 'node:fs'
import path from 'node:path'

import { expect, it } from 'vitest'
import { z } from 'zod'

import { inlineConfigs } from '../../../commands/inlineConfigs.ts'
import { deepMerge, sharedBiome, sharedPlugins } from '../../../lib/sharedConfigs.ts'
import { checkBiomeConfig, checkSingleBiomeConfig } from '../biomeConfig.ts'
import type { JsonObject } from '../../../lib/sharedConfigs.ts'

const TEMPLATE = readFileSync(path.resolve(import.meta.dirname, '../../../../templates/repo/biome.json'), 'utf8')
const WRITTEN: unknown = JSON.parse(inlineConfigs(new Map([['biome.json', TEMPLATE]])).get('biome.json') ?? '')
const GOOD = { root: true, ...sharedBiome() }
const { files, overrides } = z
	.object({ files: z.object({ includes: z.array(z.string()) }), overrides: z.array(z.json()) })
	.parse(GOOD)

const plugin = (file: string) => sharedPlugins().get(path.basename(file)) ?? ''
const messages = (config: unknown, readText = plugin) =>
	checkBiomeConfig(config, ['src/vendor/**'], readText, []).map(({ message }) => message)

/** archkit's settings with a project's edit on top. */
const edit = (change: JsonObject) => deepMerge(GOOD, change)
const rules = (change: JsonObject) => edit({ linter: { rules: change } })
const NOT_SHARED = (at: string) => `"${at}" is not archkit's setting.`

it('accepts what init writes', () => {
	expect(messages(WRITTEN)).toEqual([])
})

it('wants the settings of each app the repository has', () => {
	const withFrontend = { root: true, ...sharedBiome(['frontend']) }
	const check = (config: unknown, readText = plugin) =>
		checkBiomeConfig(config, [], readText, ['frontend']).map(({ message }) => message)
	const frontendPlugin = (file: string) => sharedPlugins(['frontend']).get(path.basename(file)) ?? ''
	expect(check(withFrontend, frontendPlugin)).toEqual([])
	expect(check(GOOD)).toEqual(
		expect.arrayContaining([
			NOT_SHARED('css'),
			'"plugins" lacks an item of archkit\'s settings.',
			"biome-plugins/form-uses-react-hook-form.grit is not archkit's plugin.",
		]),
	)
})

it('accepts extra rules, and generated code that archkit.json declares', () => {
	const config = edit({
		linter: { rules: { a11y: { useAltText: 'error' } } },
		files: { includes: [...files.includes, '!!src/vendor/**'] },
	})
	expect(messages(config)).toEqual([])
})

it.each([
	['settings from another config', { ...GOOD, extends: ['./mine.json'] }, ['It takes settings from another config.']],
	['no linter', edit({ linter: { enabled: false } }), [NOT_SHARED('linter.enabled')]],
	[
		'a shared rule switched off',
		rules({ suspicious: { noExplicitAny: 'off' } }),
		[NOT_SHARED('linter.rules.suspicious.noExplicitAny')],
	],
	[
		'a recommended rule as a warning',
		rules({ a11y: { useAltText: { level: 'warn' } } }),
		['"a11y/useAltText" is set to "warn".'],
	],
	['a whole group switched off', rules({ suspicious: 'off' }), [NOT_SHARED('linter.rules.suspicious')]],
	[
		'a higher limit',
		rules({ style: { noExcessiveLinesPerFile: { level: 'error', options: { maxLines: 9000 } } } }),
		[NOT_SHARED('linter.rules.style.noExcessiveLinesPerFile.options.maxLines')],
	],
	[
		'a rule switched off for some files',
		{
			...GOOD,
			overrides: [...overrides, { includes: ['src/**'], linter: { rules: { style: { noEnum: 'off' } } } }],
		},
		['"style/noEnum" is set to "off".'],
	],
	[
		'an excluded folder',
		edit({ files: { includes: [...files.includes, '!src/domains'] } }),
		['It leaves out "src/domains".'],
	],
	[
		'rules for only a few files',
		edit({ linter: { includes: ['nothing/**'] } }),
		['"linter.includes" changes a shared setting.'],
	],
	[
		'a domain of rules switched off',
		{ ...GOOD, overrides: [...overrides, { includes: ['src/**'], linter: { domains: { react: 'none' } } }] },
		[`"overrides[${overrides.length}].linter.domains" changes a shared setting.`],
	],
	['another style', edit({ formatter: { lineWidth: 80 } }), ['"formatter" changes a shared setting.']],
])('refuses %s', (_name, config, expected) => {
	expect(messages(config)).toEqual(expected)
})

it('names what of archkit is missing', () => {
	expect(messages({ ...GOOD, overrides: [] })).toEqual(
		overrides.map(() => '"overrides" lacks an item of archkit\'s settings.'),
	)
	expect(messages({ root: true })).toContain('"formatter" is missing.')
})

it("refuses a plugin that isn't archkit's", () => {
	expect(messages(GOOD, () => 'language js')).toHaveLength(sharedPlugins().size)
	expect(messages(GOOD, file => (file.endsWith('growable-boolean.grit') ? '' : plugin(file)))).toEqual([
		"biome-plugins/growable-boolean.grit is not archkit's plugin.",
	])
})

it('refuses a second config, which could change the rules for its folder', () => {
	const files = ['biome.json', 'apps/api/biome.json', 'src/.biome.jsonc', 'src/biome.ts']
	expect(checkSingleBiomeConfig(files).map(({ file }) => file)).toEqual(['apps/api/biome.json', 'src/.biome.jsonc'])
})
