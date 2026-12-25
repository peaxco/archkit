import { chmodSync } from 'node:fs'
import path from 'node:path'

import { expect, it } from 'vitest'

import { loadProject } from '../../../lib/project.ts'
import { BACKEND, createProject, FRONTEND, LIBRARY, summary } from '../../../testing/createProject.ts'
import { createRepository } from '../../../testing/createRepository.ts'
import { mutation } from '../mutation.ts'

const ACTION = 'src/domains/user/actions/changeEmail.ts'
const TEST = 'src/domains/user/actions/__tests__/changeEmail.test.ts'
const CODE = "// é\nif (!may(caller)) {\n\tthrow commonError('FORBIDDEN')\n}\nnotReachable(caller)\n"
/** Each file has this code, so a mutant can be in any of them. */
const STARTUP = 'src/server.ts'
const HELPER = 'src/testing/setup.ts'

type Gate = { readonly status: string; readonly observed?: number }
type Mutant = {
	readonly code: string
	readonly to: string
	readonly status: string
	readonly file?: string
	readonly within?: string
}

/** A repository whose fallow prints this, and leaves what it was called with in the report. */
function repository(config: object, print: string) {
	const fallow = `#!/bin/sh\necho "$@ $NODE_OPTIONS" > called.txt\n${print}\n`
	const { project, git } = createRepository(config, {
		[ACTION]: CODE,
		[TEST]: '',
		[STARTUP]: CODE,
		[HELPER]: CODE,
		'.fallowrc.json': `// ours\n${JSON.stringify({ overrides: [{ files: [STARTUP], rules: { 'coverage-gaps': 'off' } }] })}`,
		'called.txt': '',
		'node_modules/.bin/fallow': fallow,
	})
	chmodSync(path.join(project.root, 'node_modules/.bin/fallow'), 0o755)
	git('switch', '-qc', 'feat/x')
	return project
}

function reports(gate: Gate, mutants: readonly Mutant[], exitCode = 0, failures: readonly object[] = []) {
	const report = {
		mutants: mutants.map(mutant => {
			const start = Buffer.byteLength(CODE.slice(0, CODE.indexOf(mutant.code)))
			return {
				file: mutant.file ?? ACTION,
				line: CODE.slice(0, CODE.indexOf(mutant.code)).split('\n').length,
				status: mutant.status,
				span: [start, start + Buffer.byteLength(mutant.code)],
				function_span: mutant.within === 'other' ? [0, 3] : [3, 9],
				change: { to: mutant.to },
				covering_tests: ['a.test.ts::works'],
			}
		}),
		baseline_failures: failures,
		errors: [{ message: 'the tests fail before anything was changed' }],
		gate_outcomes: { 'mutation-min-score': { threshold: 70, ...gate } },
	}
	const print = `cat <<'REPORT'\n${JSON.stringify(report)}\nREPORT\nexit ${exitCode}`
	return mutation(repository(BACKEND, print))
}

const PASSED = { status: 'pass', observed: 88 }
const NOT_RUN = { code: "'FORBIDDEN'", to: "''", status: 'no_coverage' }
const GUARD = { code: '!may(caller)', to: 'false', status: 'survived' }

it('passes when the tests notice enough', () => {
	expect(reports(PASSED, [{ ...GUARD, status: 'killed' }])).toEqual({ status: 'passed', check: 'mutation' })
})

it('fails on a permission check that no test sees refuse, also with a good score', () => {
	expect(reports(PASSED, [GUARD])).toMatchObject({
		status: 'failed',
		findings: [
			{ rule: 'mutation/untested-refusal', file: ACTION, line: 2, message: expect.stringContaining('took') },
		],
	})
	const partlyRun = [
		{ ...NOT_RUN, status: 'killed' },
		{ ...GUARD, status: 'no_coverage' },
	]
	expect(reports(PASSED, partlyRun)).toMatchObject({
		findings: [{ rule: 'mutation/untested-refusal', message: expect.stringContaining('No test runs') }],
	})
})

it('says which changes went unnoticed when the score is too low', () => {
	const result = reports(
		{ status: 'fail', observed: 63.6 },
		[{ code: "'FORBIDDEN'", to: "''", status: 'survived' }],
		1,
	)
	expect(result).toMatchObject({ findings: [{ rule: 'mutation/low-score' }] })
	const [finding] = result.status === 'failed' ? result.findings : []
	expect(finding?.message).toContain('63%')
	expect(finding?.message).toContain("changeEmail.ts:3  `'FORBIDDEN'` → `''`: no test noticed.")
})

it('names the tests that could not count, but only when something went unnoticed', () => {
	const failure = { file: TEST, test_id: `${TEST}::refuses others`, message: 'fetch failed\n    at a.ts:1' }
	expect(reports(PASSED, [GUARD], 0, [failure])).toMatchObject({
		findings: [
			{ rule: 'mutation/untested-refusal' },
			{
				rule: 'mutation/test-left-out',
				file: TEST,
				message: expect.stringMatching(/^"refuses others" .*fetch failed$/),
			},
		],
	})
	expect(reports(PASSED, [], 0, [failure])).toMatchObject({ status: 'passed' })
})

it('lists twenty of them and counts the others', () => {
	const many = Array.from({ length: 23 }, () => ({ code: "'FORBIDDEN'", to: "''", status: 'survived' }))
	const result = reports({ status: 'fail', observed: 1 }, many, 1)
	const [finding] = result.status === 'failed' ? result.findings : []
	expect(finding?.message.split('\n')).toHaveLength(22)
	expect(finding?.message).toContain('and 3 more')
})

/** As fallow answers when no test runs a line of the change: there is no score, so no gate. */
const UNTESTED = { status: 'skipped' }

it('fails when no test runs any of the changed code, and lists it', () => {
	const result = reports(UNTESTED, [NOT_RUN])
	expect(result).toMatchObject({ findings: [{ rule: 'mutation/never-run' }] })
	const [finding] = result.status === 'failed' ? result.findings : []
	expect(finding?.message).toContain(`${ACTION}:3  \`'FORBIDDEN'\` → \`''\`: no test runs this.`)
})

it('says nothing about code that needs no test, and still names the rest', () => {
	const excused = [
		{ ...NOT_RUN, file: STARTUP },
		{ ...NOT_RUN, file: HELPER },
		{ ...NOT_RUN, code: 'notReachable(caller)' },
	]
	expect(reports(UNTESTED, excused)).toMatchObject({ status: 'skipped', cause: 'notApplicable' })
	const result = reports(UNTESTED, [...excused, NOT_RUN])
	const [finding] = result.status === 'failed' ? result.findings : []
	expect(finding?.message.split('\n')).toHaveLength(2)
})

it('fails on a function that no test runs beside one that is tested, and names it once', () => {
	const tested = { ...GUARD, status: 'killed' }
	const missed = { ...NOT_RUN, within: 'other' }
	expect(reports(PASSED, [tested, missed])).toMatchObject({ findings: [{ rule: 'mutation/never-run' }] })
	const unnoticed = { code: "'FORBIDDEN'", to: "'x'", status: 'survived' }
	const result = reports({ status: 'fail', observed: 50 }, [tested, unnoticed, missed], 1)
	const messages =
		result.status === 'failed' ? result.findings.map(({ message }) => message.split('\n').slice(1)) : []
	expect(messages).toEqual([[expect.stringContaining("→ `'x'`")], [expect.stringContaining("→ `''`")]])
})

it.each(['killed', 'survived', 'timeout', 'pending'])(
	'leaves the rest of a function to the score, once a test runs some of it: %s',
	status => {
		expect(reports(PASSED, [{ ...NOT_RUN, to: "'x'", status }, NOT_RUN])).toMatchObject({ status: 'passed' })
	},
)

it('skips a change without anything to break', () => {
	expect(reports({ status: 'skipped' }, [])).toMatchObject({
		status: 'skipped',
		cause: 'notApplicable',
	})
})

it('fails when fallow fails for another reason, and passes on what it said', () => {
	expect(reports(PASSED, [], 2)).toMatchObject({
		findings: [{ rule: 'mutation/failed', message: 'the tests fail before anything was changed' }],
	})
	expect(mutation(repository(BACKEND, 'echo it broke >&2; exit 2'))).toMatchObject({
		findings: [{ rule: 'mutation/failed', message: 'it broke' }],
	})
})

it('breaks code around a database only in a backend, and keeps its tests off the network', () => {
	const called = 'cat called.txt >&2; exit 2'
	const messageFor = (config: object) => {
		const result = mutation(repository(config, called))
		return result.status === 'failed' ? result.findings.map(({ message }) => message).join('') : ''
	}
	expect(messageFor(BACKEND)).toMatch(/--allow-side-effects.*--import=file:.*configs\/offline\.mjs/)
	expect(messageFor(FRONTEND)).not.toMatch(/side-effects|offline/)
	expect([BACKEND, FRONTEND].map(messageFor)).toEqual(
		Array.from({ length: 2 }, () => expect.stringMatching(/--import=file:.*configs\/propertySeed\.mjs/)),
	)
})

it('skips what it has nothing to say about', () => {
	expect(summary(mutation(createProject({ kind: 'monorepo' }, {})))).toEqual(['skipped'])
	expect(mutation(createProject(BACKEND, {}))).toMatchObject({ reason: 'Nothing to check yet' })
	expect(mutation(createProject(BACKEND, { [TEST]: '' }))).toMatchObject({ status: 'skipped' })
})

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
