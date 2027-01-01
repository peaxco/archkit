import { chmodSync } from 'node:fs'
import path from 'node:path'

import { expect, it, vi } from 'vitest'

import { BACKEND, createProject, FRONTEND, summary } from '../../../testing/createProject.ts'
import { createRepository } from '../../../testing/createRepository.ts'
import { mutation } from '../mutation.ts'

const cores = vi.hoisted(() => vi.fn(() => 2))
vi.mock('node:os', async original => ({ ...(await original<typeof import('node:os')>()), availableParallelism: cores }))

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
		'vitest.setup.ts': CODE,
		'.storybook/main.ts': CODE,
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

it('leaves code that needs no test out of the list for a low score, unless a test runs it', () => {
	const unnoticed = { code: "'FORBIDDEN'", to: "'x'", status: 'survived' }
	const files = [STARTUP, HELPER, 'vitest.setup.ts', '.storybook/main.ts']
	const listed = (status: string) => {
		const mutants = [...files.map(file => ({ ...NOT_RUN, status, file })), unnoticed]
		const result = reports({ status: 'fail', observed: 50 }, mutants, 1)
		const [finding] = result.status === 'failed' ? result.findings : []
		return finding?.message
			.split('\n')
			.slice(1)
			.map(line => line.split(':')[0])
	}
	expect(listed('no_coverage')).toEqual([ACTION])
	// The score counts these, so the list has to name them.
	expect(listed('survived')).toEqual([...files, ACTION])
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

/** What fallow was called with. */
function messageFor(config: object): string {
	const result = mutation(repository(config, 'cat called.txt >&2; exit 2'))
	return result.status === 'failed' ? result.findings.map(({ message }) => message).join('') : ''
}

it('breaks code around a database only in a backend, and keeps its tests off the network', () => {
	expect(messageFor(BACKEND)).toMatch(/--allow-side-effects.*--import=file:.*configs\/offline\.mjs/)
	expect(messageFor(FRONTEND)).not.toMatch(/side-effects|offline/)
	expect([BACKEND, FRONTEND].map(messageFor)).toEqual(
		Array.from({ length: 2 }, () => expect.stringMatching(/--import=file:.*configs\/propertySeed\.mjs/)),
	)
})

it('runs at most four at a time, and leaves a small machine its lower number', () => {
	cores.mockReturnValueOnce(24)
	expect(messageFor(BACKEND)).toContain('--concurrency 4 ')
	cores.mockReturnValueOnce(4)
	expect(messageFor(BACKEND)).toMatch(/^mutation (?!.*--concurrency)/)
})

it('skips what it has nothing to say about', () => {
	expect(summary(mutation(createProject({ kind: 'monorepo' }, {})))).toEqual(['skipped'])
	expect(mutation(createProject(BACKEND, {}))).toMatchObject({ reason: 'Nothing to check yet' })
	expect(mutation(createProject(BACKEND, { [TEST]: '' }))).toMatchObject({ status: 'skipped' })
})
