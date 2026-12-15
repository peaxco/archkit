import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { z } from 'zod'

import { PACKAGE_ROOT, readOwnJson } from '../lib/ownFiles.ts'
import { listFiles } from '../lib/project.ts'
import { deepMerge } from '../lib/sharedConfigs.ts'

const TEMPLATES = path.join(PACKAGE_ROOT, 'templates')

const jsonObject = z.record(z.string(), z.json())
type JsonObject = z.infer<typeof jsonObject>

type Replacements = Readonly<Record<string, string>>

/** File → content, relative to the new project. */
export type FilePlan = ReadonlyMap<string, string>

/** Puts templates on top of each other. Their package.json files are merged, other files replaced. */
export function planFiles(names: readonly string[], replacements: Replacements, folder = ''): FilePlan {
	const plan = new Map<string, string>()
	const add = (file: string, content: string) => plan.set(path.posix.join(folder, file), content)
	let manifest: JsonObject = {}
	for (const name of names) {
		for (const file of listFiles(path.join(TEMPLATES, name))) {
			const content = fill(readFileSync(path.join(TEMPLATES, name, file), 'utf8'), replacements)
			if (file === 'package.json') {
				manifest = merge(manifest, jsonObject.parse(JSON.parse(content)))
				continue
			}
			add(realName(fill(file, replacements)), content)
		}
	}
	if (Object.keys(manifest).length > 0) {
		add('package.json', toJson(withVersions(manifest)))
	}
	return plan
}

/** Files that npm and yarn leave out of a package, so the templates keep them under another name. */
const STORED_AS: ReadonlyMap<string, string> = new Map([
	['_gitignore', '.gitignore'],
	['_yarnrc.yml', '.yarnrc.yml'],
	['_github', '.github'],
])

function realName(file: string): string {
	return file
		.split('/')
		.map(part => STORED_AS.get(part) ?? part)
		.join('/')
}

/** Files of the plan that are there already. */
export function conflicts(target: string, plan: FilePlan): string[] {
	return [...plan.keys()].filter(file => existsSync(path.join(target, file)))
}

export function writeFiles(target: string, plan: FilePlan): string[] {
	for (const [file, content] of plan) {
		const full = path.join(target, file)
		mkdirSync(path.dirname(full), { recursive: true })
		writeFileSync(full, content)
	}
	return [...plan.keys()]
}

/** How a new project refers to this package: the published version, or this checkout while it is local. */
export function ownVersion(): string {
	const isInstalled = PACKAGE_ROOT.includes(`${path.sep}node_modules${path.sep}`)
	const { version } = z.object({ version: z.string() }).parse(readOwnJson('package.json'))
	return isInstalled ? `^${version}` : `portal:${PACKAGE_ROOT}`
}

function fill(text: string, replacements: Replacements): string {
	return Object.entries(replacements).reduce((result, [from, to]) => result.replaceAll(from, to), text)
}

function merge(base: JsonObject, extra: JsonObject): JsonObject {
	return Object.fromEntries(
		Object.entries(deepMerge(base, extra)).map(([key, value]) => {
			const object = jsonObject.safeParse(value)
			return [key, object.success ? sortKeys(object.data, key) : value]
		}),
	)
}

function sortKeys(object: JsonObject, key: string): JsonObject {
	if (!key.endsWith('ependencies')) {
		return object
	}
	return Object.fromEntries(Object.entries(object).sort(([a], [b]) => (a < b ? -1 : 1)))
}

/** Templates leave versions empty. versions.json holds one tested set for all of them. */
function withVersions(manifest: JsonObject): JsonObject {
	const versions = z.record(z.string(), z.string()).parse(readOwnJson('templates/versions.json'))
	const pin = (value: JsonObject[string] | undefined) => {
		const dependencies = z.record(z.string(), z.string()).parse(value ?? {})
		return Object.fromEntries(
			Object.entries(dependencies).map(([name, range]) => [name, range || versions[name] || '*']),
		)
	}
	const pinned = { ...manifest }
	for (const key of ['dependencies', 'devDependencies']) {
		if (key in manifest) {
			pinned[key] = pin(manifest[key])
		}
	}
	return pinned
}

function toJson(value: JsonObject): string {
	return `${JSON.stringify(value, null, '\t')}\n`
}
