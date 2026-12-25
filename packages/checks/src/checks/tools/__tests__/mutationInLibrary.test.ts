import path from 'node:path'

import { expect, it } from 'vitest'

import { loadProject } from '../../../lib/project.ts'
import { LIBRARY } from '../../../testing/createProject.ts'
import { createRepository } from '../../../testing/createRepository.ts'
import { mutation } from '../mutation.ts'

/** A library of a monorepo, checked by the real fallow. No test leads to the changed code, so nothing has to be installed. */
function workspace(change: Readonly<Record<string, string>>) {
	const manifest = {
		name: '@demo/pricing',
		type: 'module',
		exports: './src/index.ts',
		devDependencies: { vitest: '5' },
	}
	const { project, git, write } = createRepository(
		{ kind: 'monorepo' },
		{
			'package.json': JSON.stringify({ name: 'demo', workspaces: ['packages/*'] }),
			'packages/pricing/archkit.json': JSON.stringify(LIBRARY),
			'packages/pricing/package.json': JSON.stringify(manifest),
			'packages/pricing/.fallowrc.json': '{ "mutation": { "minScore": 70 } }',
			'packages/pricing/src/index.ts': 'export const one = 1\n',
			'packages/pricing/src/__tests__/two.test.ts': "import { it } from 'vitest'\n\nit('adds', () => {})\n",
		},
	)
	git('switch', '-qc', 'feat/x')
	for (const [file, text] of Object.entries(change)) {
		write(`packages/pricing/${file}`, text)
	}
	return mutation(loadProject(path.join(project.root, 'packages/pricing')))
}

it('sees in what fallow really reports that no test runs the change', () => {
	const index = 'export const one = 1\nexport const less = (n: number) => (n > 2 ? n - 1 : n)\n'
	expect(workspace({ 'src/index.ts': index })).toMatchObject({
		findings: [{ rule: 'mutation/never-run', message: expect.stringContaining('src/index.ts:2') }],
	})
})

it('says nothing of a change that only a browser test runs, and still names the rest', () => {
	const less = 'export const less = (n: number) => (n > 2 ? n - 1 : n)\n'
	const change = {
		'src/less.ts': less,
		'src/__tests__/less.e2e.ts':
			"import { test } from '@playwright/test'\n\nimport { less } from '../less.ts'\n\ntest('takes one', () => {\n\tless(3)\n})\n",
	}
	expect(workspace(change)).toMatchObject({ status: 'skipped', reason: 'Nothing in this change can be measured' })
	const result = workspace({ ...change, 'src/index.ts': `export const one = 1\n${less}` })
	const [finding] = result.status === 'failed' ? result.findings : []
	expect(finding).toMatchObject({ rule: 'mutation/never-run', message: expect.stringContaining('src/index.ts:2') })
	expect(finding?.message).not.toContain('src/less.ts')
})

const STORYBOOK = {
	name: '@demo/pricing',
	type: 'module',
	exports: './src/index.ts',
	scripts: { 'test:stories': 'vitest run --config vitest.stories.config.ts' },
	devDependencies: { '@storybook/react-vite': '10', storybook: '10', vitest: '5' },
}

it('says nothing of stories, what only they import and the settings of tools, and still names the rest', () => {
	const less = 'export const less = (n: number) => (n > 2 ? n - 1 : n)\n'
	const setting =
		'export default { stories: ["../src/**/*.stories.tsx"], less: (n: number) => (n > 2 ? n - 1 : n) }\n'
	const change = {
		'package.json': JSON.stringify(STORYBOOK),
		'src/less.ts': less,
		'src/less.stories.tsx':
			"import { less } from './less.ts'\n\nexport default { title: 'Less' }\nexport const Basic = { play: (n: number) => (n > 2 ? less(n) : n) }\n",
		'.storybook/main.ts': setting,
		'vitest.stories.config.ts': setting,
		'vitest.setup.ts': less,
	}
	expect(workspace(change)).toMatchObject({ status: 'skipped', reason: 'Nothing in this change can be measured' })
	// Used, because fallow never tries code that nothing imports.
	const index =
		"export const one = 1\nexport { less } from './lost.ts'\nexport { less as other } from './lost.config.ts'\n"
	const result = workspace({ ...change, 'src/index.ts': index, 'src/lost.ts': less, 'src/lost.config.ts': less })
	const [finding] = result.status === 'failed' ? result.findings : []
	expect(finding?.rule).toBe('mutation/never-run')
	const files = finding?.message
		.split('\n')
		.slice(1)
		.map(line => line.split(':')[0])
	expect([...new Set(files)].sort()).toEqual(['src/lost.config.ts', 'src/lost.ts'])
})

it.each([
	['only types', { 'src/index.ts': 'export const one = 1\nexport type One = typeof one\n' }],
	[
		'only functions that are there not to run',
		{
			'src/index.ts': `export const one = 1
/** é */
export function never(value: never): never {
	throw new Error(\`Not reached: \${JSON.stringify(value)}\`)
}
export const actors = { send: () => Promise.reject(new Error('Not provided')) }
`,
		},
	],
	[
		'only a package.json, which the root has too',
		{ 'package.json': '{ "name": "@demo/pricing", "type": "module" }' },
	],
])('skips a change of %s', (_name, change) => {
	expect(workspace(change)).toMatchObject({
		status: 'skipped',
		reason: 'Nothing in this change can be measured',
	})
})
