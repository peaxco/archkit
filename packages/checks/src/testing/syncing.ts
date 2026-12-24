import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { init } from '../commands/init.ts'
import { sync } from '../commands/sync.ts'

import { createFolder } from './createProject.ts'
import { layoutFrom } from './layoutFrom.ts'

export const started = (command: string) => {
	const root = createFolder({})
	init({ root, name: 'demo', layout: layoutFrom(command) })
	return root
}

export const read = (root: string, file: string) => readFileSync(path.join(root, file), 'utf8')
export const edit = (root: string, file: string, change: (text: string) => string) =>
	writeFileSync(path.join(root, file), change(read(root, file)))
/** Sets one value deep in a JSON file, making the objects on the way. */
export const setJson = (root: string, file: string, at: readonly string[], value: unknown) =>
	edit(root, file, text => {
		const json = JSON.parse(text)
		const [last, ...way] = [...at].reverse()
		let node = json
		for (const key of way.reverse()) {
			node[key] ??= {}
			node = node[key]
		}
		node[last ?? ''] = value
		return `${JSON.stringify(json, null, '\t')}\n`
	})

export const run = (root: string, options: { check?: boolean; overwrite?: boolean } = {}) =>
	sync(root, { check: options.check ?? false, overwrite: options.overwrite ?? false })

/** "added file" or "updated file" for each change; the reason when sync refused. */
export const changed = (root: string, options: { check?: boolean; overwrite?: boolean } = {}) => {
	const result = run(root, options)
	if (result.status === 'refused') {
		return [result.reason]
	}
	return result.files.flatMap(({ file, outcome }) =>
		outcome.kind === 'added' || outcome.kind === 'updated' ? [`${outcome.kind} ${file}`] : [],
	)
}
