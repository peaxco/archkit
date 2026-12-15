import { z } from 'zod'

import type { Finding } from '../../lib/findings.ts'
import { readOwnJson } from '../../lib/ownFiles.ts'

const FILE = 'biome.json'
const BASE = 'archkit/configs/biome.base.json'

/** A project may add rules and settings for a language. All else is shared. */
const OWN_SETTINGS = new Set(['css', 'extends', 'files', 'html', 'json', 'linter', 'overrides', 'plugins', 'root'])
const OWN_OVERRIDES = new Set(['css', 'html', 'includes', 'json', 'linter', 'plugins'])

const groupSchema = z.union([z.string(), z.record(z.string(), z.unknown())])
const rulesSchema = z.record(z.string(), groupSchema).default({})
const linterSchema = z.looseObject({ rules: rulesSchema }).optional()
const levelSchema = z.union([z.string(), z.looseObject({ level: z.string() }).transform(({ level }) => level)])

const biomeSchema = z.looseObject({
	extends: z.union([z.string().transform(one => [one]), z.array(z.string())]).default([]),
	files: z.looseObject({ includes: z.array(z.string()).default([]) }).optional(),
	linter: linterSchema,
	overrides: z.array(z.looseObject({ linter: linterSchema })).default([]),
})

type Rules = z.infer<typeof rulesSchema>
type Files = z.infer<typeof biomeSchema>['files']

/** Without this, one line in biome.json could switch a shared rule off and every check would still pass. */
export function checkBiomeConfig(raw: unknown, exempt: readonly string[]): Finding[] {
	const parsed = biomeSchema.safeParse(raw)
	if (!parsed.success) return [problem("It is missing or can't be read.", 'Copy it from the archkit template.')]
	const config = parsed.data
	const shared = sharedRules()
	return [
		...(config.extends.join() === BASE
			? []
			: [problem('It does not extend only the shared config.', `Write "extends": ["${BASE}"].`)]),
		...unknownSettings(config, OWN_SETTINGS, ''),
		...disabled(raw, ''),
		...checkFiles(config.files, exempt),
		...checkLinter(config.linter, '', shared),
		...config.overrides.flatMap((override, index) => [
			...unknownSettings(override, OWN_OVERRIDES, `overrides[${index}].`),
			...checkLinter(override.linter, `overrides[${index}].`, shared),
		]),
	]
}

/** A second config applies to its own folder, where it can change anything. */
export function checkSingleBiomeConfig(files: readonly string[]): Finding[] {
	return files
		.filter(file => file !== FILE && /(^|\/)\.?biome\.jsonc?$/.test(file))
		.map(file => ({ ...problem('A second Biome config can change the shared rules.', 'Delete it.'), file }))
}

/** "includes" and "domains" switch rules off just as well as a rule's own level. "enabled" is checked for every tool. */
function checkLinter(linter: z.infer<typeof linterSchema>, prefix: string, shared: ReadonlySet<string>): Finding[] {
	if (linter === undefined) return []
	const unknown = unknownSettings(linter, new Set(['enabled', 'rules']), `${prefix}linter.`)
	return [...unknown, ...checkRules(linter.rules, shared)]
}

function checkRules(rules: Rules, shared: ReadonlySet<string>): Finding[] {
	return Object.entries(rules).flatMap(([group, value]) => {
		if (typeof value === 'string') return [loweredRule(group, value)]
		return Object.entries(value).flatMap(([name, setting]) => {
			const rule = `${group}/${name}`
			const level = levelSchema.safeParse(setting).data ?? 'nothing'
			if (level !== 'error') return [loweredRule(rule, level)]
			return shared.has(rule)
				? [problem(`"${rule}" replaces the shared settings of that rule.`, 'Remove it from biome.json.')]
				: []
		})
	})
}

function checkFiles(files: Files, exempt: readonly string[]): Finding[] {
	if (files === undefined) return []
	const excluded = files.includes.filter(glob => glob.startsWith('!')).map(glob => glob.replace(/^!+/, ''))
	return [
		...unknownSettings(files, new Set(['includes']), 'files.'),
		...excluded
			.filter(glob => !exempt.includes(glob))
			.map(glob =>
				problem(
					`It leaves out "${glob}".`,
					'Only generated code is exempt. Add the same path to extraGenerated in archkit.json, with a reason.',
				),
			),
	]
}

function unknownSettings(config: object, allowed: ReadonlySet<string>, prefix: string): Finding[] {
	return Object.keys(config)
		.filter(key => key !== '$schema' && !allowed.has(key))
		.map(key => problem(`"${prefix}${key}" changes a shared setting.`, 'Remove it from biome.json.'))
}

/** "enabled": false, at any depth */
function disabled(value: unknown, place: string): Finding[] {
	if (typeof value !== 'object' || value === null) return []
	return Object.entries(value).flatMap(([key, child]) => {
		const here = place === '' ? key : `${place}.${key}`
		return key === 'enabled' && child === false
			? [problem(`"${here}" switches checks off.`, 'Remove it from biome.json.')]
			: disabled(child, here)
	})
}

function sharedRules(): ReadonlySet<string> {
	const { linter } = biomeSchema.parse(readOwnJson('configs/biome.base.json'))
	return new Set(
		Object.entries(linter?.rules ?? {}).flatMap(([group, rules]) =>
			typeof rules === 'string' ? [] : Object.keys(rules).map(name => `${group}/${name}`),
		),
	)
}

function loweredRule(rule: string, level: string): Finding {
	return problem(`"${rule}" is set to "${level}".`, 'Remove it, or suppress single lines with a reason.')
}

function problem(message: string, fix: string): Finding {
	return { rule: 'setup/biome', file: FILE, line: 1, message, fix }
}
