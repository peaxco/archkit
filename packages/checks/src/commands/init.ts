import { existsSync } from 'node:fs'
import path from 'node:path'

import type { Config } from '../lib/config.ts'
import { notReachable } from '../utils/notReachable.ts'
import type { FilePlan } from './templates.ts'
import { conflicts, ownVersion, planFiles, writeFiles } from './templates.ts'

type Kind = Exclude<Config['kind'], 'contracts'>
type Runtime = 'node' | 'workers'

type InitOptions = {
	readonly root: string
	readonly name: string
	readonly kind: Kind
	readonly runtime: Runtime
}

type InitResult =
	| { readonly status: 'created'; readonly files: number }
	| { readonly status: 'refused'; readonly reason: string }

export function init({ root, name, kind, runtime }: InitOptions): InitResult {
	if (!/^[a-z][a-z0-9-]*$/.test(name))
		return { status: 'refused', reason: `"${name}" is not a name. Use kebab-case.` }
	if (existsSync(path.join(root, 'src')))
		return { status: 'refused', reason: 'There is already a src folder here. init only starts new projects.' }
	const plan = planProject(kind, runtime, name)
	const existing = conflicts(root, plan)
	if (existing.length > 0) {
		const reason = `These files are here already, and init would replace them: ${existing.join(', ')}. Nothing was written.`
		return { status: 'refused', reason }
	}
	return { status: 'created', files: writeFiles(root, plan).length }
}

function planProject(kind: Kind, runtime: Runtime, name: string): FilePlan {
	const backend = ['backend', `backend-${runtime}`]
	const replacements = {
		'{{name}}': name,
		// The formatter would put spaces into braces inside JSX.
		__name__: name,
		'{{runtime}}': runtime,
		'{{archkit}}': ownVersion(),
		'{{modules}}': './node_modules',
	}
	switch (kind) {
		case 'backend':
			return planFiles(['repo', ...backend], replacements)
		case 'frontend':
			return planFiles(['repo', 'frontend'], replacements)
		case 'monorepo': {
			const hoisted = { ...replacements, '{{modules}}': '../../node_modules' }
			const app = (folder: string, templates: readonly string[]) => {
				const workspace = `@${name}/${path.basename(folder)}`
				return planFiles(['workspace', ...templates], { ...hoisted, '{{workspace}}': workspace }, folder)
			}
			return new Map([
				...planFiles(['repo', 'monorepo'], replacements),
				...planFiles(['contracts'], hoisted, 'packages/contracts'),
				...app('apps/api', [...backend, 'monorepo-backend']),
				...app('apps/web', ['frontend', 'monorepo-frontend']),
			])
		}
		default:
			return notReachable(kind)
	}
}
