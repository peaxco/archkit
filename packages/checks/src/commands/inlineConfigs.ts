import { readFileSync } from 'node:fs'
import path from 'node:path'

import { z } from 'zod'

import { PACKAGE_ROOT } from '../lib/ownFiles.ts'
import {
	BIOME_BASE,
	deepMerge,
	FALLOW_BASE,
	PLUGINS_FOLDER,
	sharedBiome,
	sharedFallow,
	sharedPlugins,
	sharedTsconfig,
	toJsonText,
} from '../lib/sharedConfigs.ts'
import type { JsonObject, Part } from '../lib/sharedConfigs.ts'

import type { FilePlan } from './templates.ts'

const jsonObject = z.record(z.string(), z.json())

/** How a template names archkit's config. The project gets the config itself, written out. */
const FROM_ARCHKIT = '@peax/archkit/configs/'

/**
 * Templates say which of archkit's configs a file starts from, with "extends". A new project gets that config written
 * out in full instead, so nothing in it reads a config from inside archkit.
 */
export function inlineConfigs(plan: FilePlan, partsIn: (folder: string) => readonly Part[] = () => []): FilePlan {
	const inlined = new Map<string, string>()
	for (const [file, content] of plan) {
		for (const [name, text] of inline(file, content, partsIn(path.posix.dirname(file)))) {
			inlined.set(name, text)
		}
	}
	return inlined
}

function inline(file: string, content: string, parts: readonly Part[]): [string, string][] {
	const name = path.posix.basename(file)
	if (name === 'tsconfig.json') {
		return [[file, inlineTsconfig(content)]]
	}
	if (name === '.fallowrc.json') {
		return [[file, inlineJson(content, `npm:${FROM_ARCHKIT}`, FALLOW_BASE, sharedFallow(parts))]]
	}
	if (name === 'biome.json') {
		const folder = path.posix.dirname(file)
		const plugins = [...sharedPlugins(parts)].map(([plugin, text]): [string, string] => [
			path.posix.join(folder, PLUGINS_FOLDER, plugin),
			text,
		])
		return [[file, inlineJson(content, FROM_ARCHKIT, BIOME_BASE, sharedBiome(parts))], ...plugins]
	}
	const whole = WHOLE_FILES.get(name)
	return [[file, whole === undefined ? content : inlineWhole(content, whole.pointer, whole.source)]]
}

/** Files that only point to archkit's, and become a copy of it. */
const WHOLE_FILES: ReadonlyMap<string, { readonly pointer: string; readonly source: string }> = new Map([
	['.prettierrc.json', { pointer: JSON.stringify(`${FROM_ARCHKIT}prettier.json`), source: 'configs/prettier.json' }],
	[
		'commitlint.config.mjs',
		{ pointer: `export { default } from '${FROM_ARCHKIT}commitlint.mjs'`, source: 'configs/commitlint.mjs' },
	],
])

/** "$schema" stays first and "root" next to it; archkit's settings follow, then what the template adds. */
function inlineJson(content: string, prefix: string, source: string, shared: JsonObject): string {
	const { extends: parents, $schema, root, ...own } = jsonObject.parse(JSON.parse(content))
	if (!JSON.stringify(parents ?? []).includes(`${prefix}${path.posix.basename(source)}`)) {
		return content
	}
	const head: JsonObject = { ...($schema === undefined ? {} : { $schema }), ...(root === undefined ? {} : { root }) }
	return toJsonText({ ...head, ...deepMerge(shared, own) })
}

function inlineTsconfig(content: string): string {
	const { extends: parent, compilerOptions, ...rest } = jsonObject.parse(JSON.parse(content))
	if (typeof parent !== 'string' || !parent.startsWith(FROM_ARCHKIT)) {
		return content
	}
	const shared = jsonObject.parse(sharedTsconfig(`configs/${parent.slice(FROM_ARCHKIT.length)}`)['compilerOptions'])
	const own = jsonObject.parse(compilerOptions ?? {})
	return toJsonText({ compilerOptions: { ...shared, ...own }, ...rest })
}

function inlineWhole(content: string, pointer: string, source: string): string {
	return content.trim() === pointer ? readFileSync(path.join(PACKAGE_ROOT, source), 'utf8') : content
}
