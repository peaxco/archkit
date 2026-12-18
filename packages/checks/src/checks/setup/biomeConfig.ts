import { isDeepStrictEqual } from 'node:util'

import { z } from 'zod'

import {
	absentFrom,
	BIOME_SOURCES,
	describeAbsent,
	orSync,
	PLUGINS_FOLDER,
	sharedBiome,
	sharedPlugins,
} from '../../lib/sharedConfigs.ts'
import type { Finding } from '../../lib/findings.ts'
import type { JsonObject, Part } from '../../lib/sharedConfigs.ts'

const FILE = 'biome.json'

/** A project may add rules and settings for a language. All else must be archkit's, exactly. */
export const BIOME_OWN_SETTINGS = new Set([
	'$schema',
	'css',
	'files',
	'html',
	'json',
	'linter',
	'overrides',
	'plugins',
	'root',
])
const OWN_OVERRIDES = new Set(['css', 'html', 'includes', 'json', 'linter', 'plugins'])

const groupSchema = z.union([z.string(), z.record(z.string(), z.unknown())])
const rulesSchema = z.record(z.string(), groupSchema).default({})
const linterSchema = z.looseObject({ rules: rulesSchema }).optional()
const levelSchema = z.union([z.string(), z.looseObject({ level: z.string() }).transform(({ level }) => level)])

const biomeSchema = z.looseObject({
	files: z.looseObject({ includes: z.array(z.string()).default([]) }).optional(),
	linter: linterSchema,
	overrides: z.array(z.looseObject({ linter: linterSchema })).default([]),
})

type Rules = z.infer<typeof rulesSchema>
type Files = z.infer<typeof biomeSchema>['files']

/**
 * Without this, one line in biome.json could switch a shared rule off and every check would still pass. The project
 * has archkit's settings written out, so everything of archkit's must be there, unchanged.
 */
export function checkBiomeConfig(
	raw: unknown,
	exempt: readonly string[],
	readText: (file: string) => string,
	parts: readonly Part[],
): Finding[] {
	const parsed = biomeSchema.safeParse(raw)
	const object = z.record(z.string(), z.unknown()).safeParse(raw)
	if (!parsed.success || !object.success) {
		return [problem("It is missing or can't be read.", orSync('Copy it from a project that archkit init made.'))]
	}
	if ('extends' in object.data) {
		return [
			problem(
				'It takes settings from another config.',
				"Write archkit's settings into it, as archkit init does.",
			),
		]
	}
	const config = parsed.data
	const shared = sharedBiome(parts)
	const changed = Object.keys(shared).filter(
		key => !BIOME_OWN_SETTINGS.has(key) && !isDeepStrictEqual(object.data[key], shared[key]),
	)
	const isInChanged = (at: string) => changed.some(key => at === key || at.startsWith(`${key}.`))
	const baseOverrides = z.array(z.unknown()).parse(shared['overrides'])
	const absent = absentFrom(shared, object.data).filter(one => !isInChanged(one.path))
	const reported = new Set(absent.map(one => one.path))
	return [
		...changed.map(key =>
			problem(
				key in object.data ? `"${key}" changes a shared setting.` : `"${key}" is missing.`,
				orSync(`Set it as node_modules/@peax/archkit/${BIOME_SOURCES} has it.`),
			),
		),
		...absent.map(one => {
			const { message, fix } = describeAbsent(one, BIOME_SOURCES)
			return problem(message, fix)
		}),
		...unknownSettings(config, new Set([...BIOME_OWN_SETTINGS, ...Object.keys(shared)]), ''),
		...disabled(raw, '')
			.filter(at => !reported.has(at))
			.map(at => problem(`"${at}" switches checks off.`, 'Remove it from biome.json.')),
		...checkFiles(config.files, exempt, sharedIncludes(shared)),
		...checkLinter(config.linter, '', sharedRules(shared)),
		...config.overrides.flatMap((override, index) =>
			baseOverrides.some(one => isDeepStrictEqual(one, override))
				? []
				: [
						...unknownSettings(override, OWN_OVERRIDES, `overrides[${index}].`),
						...checkLinter(override.linter, `overrides[${index}].`, new Set()),
					],
		),
		...checkPlugins(readText, parts),
	]
}

/** A plugin's text can switch its rule off as well as a setting can. */
function checkPlugins(readText: (file: string) => string, parts: readonly Part[]): Finding[] {
	return [...sharedPlugins(parts)]
		.filter(([name, text]) => readText(`${PLUGINS_FOLDER}/${name}`) !== text)
		.map(([name]) => ({
			...problem(
				`${PLUGINS_FOLDER}/${name} is not archkit's plugin.`,
				orSync('Copy it from node_modules/@peax/archkit/configs/grit.'),
			),
			file: `${PLUGINS_FOLDER}/${name}`,
		}))
}

/** A second config applies to its own folder, where it can change anything. */
export function checkSingleBiomeConfig(files: readonly string[]): Finding[] {
	return files
		.filter(file => file !== FILE && /(^|\/)\.?biome\.jsonc?$/.test(file))
		.map(file => ({ ...problem('A second Biome config can change the shared rules.', 'Delete it.'), file }))
}

/** "includes" and "domains" switch rules off just as well as a rule's own level. "enabled" is checked for every tool. */
function checkLinter(linter: z.infer<typeof linterSchema>, prefix: string, shared: ReadonlySet<string>): Finding[] {
	if (linter === undefined) {
		return []
	}
	const unknown = unknownSettings(linter, new Set(['enabled', 'rules']), `${prefix}linter.`)
	return [...unknown, ...checkRules(linter.rules, shared)]
}

/** archkit's own rules are compared as a whole. A rule the project adds can only be an error. */
function checkRules(rules: Rules, shared: ReadonlySet<string>): Finding[] {
	return Object.entries(rules).flatMap(([group, value]) => {
		// A shared group replaced as a whole is reported as a changed setting.
		if (
			shared.has(group) ||
			(typeof value === 'string' && [...shared].some(rule => rule.startsWith(`${group}/`)))
		) {
			return []
		}
		if (typeof value === 'string') {
			return [loweredRule(group, value)]
		}
		return Object.entries(value).flatMap(([name, setting]) => {
			const rule = `${group}/${name}`
			const level = levelSchema.safeParse(setting).data ?? 'nothing'
			return shared.has(rule) || level === 'error' ? [] : [loweredRule(rule, level)]
		})
	})
}

function checkFiles(files: Files, exempt: readonly string[], shared: readonly string[]): Finding[] {
	if (files === undefined) {
		return []
	}
	const excluded = files.includes
		.filter(glob => glob.startsWith('!') && !shared.includes(glob))
		.map(glob => glob.replace(/^!+/, ''))
	return [
		...unknownSettings(files, new Set(['includes', 'ignoreUnknown']), 'files.'),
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

/** Where "enabled" is false, at any depth */
function disabled(value: unknown, place: string): string[] {
	if (typeof value !== 'object' || value === null) {
		return []
	}
	return Object.entries(value).flatMap(([key, child]) => {
		const here = place === '' ? key : `${place}.${key}`
		return key === 'enabled' && child === false ? [here] : disabled(child, here)
	})
}

/** Rule names, and settings such as "preset" that sit beside the groups. */
function sharedRules(shared: JsonObject): ReadonlySet<string> {
	const { linter } = biomeSchema.parse(shared)
	return new Set(
		Object.entries(linter?.rules ?? {}).flatMap(([group, rules]) =>
			typeof rules === 'string' ? [group] : Object.keys(rules).map(name => `${group}/${name}`),
		),
	)
}

function sharedIncludes(shared: JsonObject): string[] {
	return biomeSchema.parse(shared).files?.includes ?? []
}

function loweredRule(rule: string, level: string): Finding {
	return problem(`"${rule}" is set to "${level}".`, 'Remove it, or suppress single lines with a reason.')
}

function problem(message: string, fix: string): Finding {
	return { rule: 'setup/biome', file: FILE, line: 1, message, fix }
}
