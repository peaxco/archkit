import { chmodSync } from 'node:fs'
import path from 'node:path'

import { expect, it } from 'vitest'

import { BACKEND, createProject, FRONTEND, summary } from '../../../testing/createProject.ts'
import { createRepository } from '../../../testing/createRepository.ts'
import { mutation } from '../mutation.ts'

const ACTION = 'src/domains/user/actions/changeEmail.ts'
const TEST = 'src/domains/user/actions/__tests__/changeEmail.test.ts'
const CODE = "// é\nif (!may(caller)) {\n\tthrow commonError('FORBIDDEN')\n}\n"

type Gate = { readonly status: string; readonly observed?: number }
type Mutant = { readonly code: string; readonly to: string; readonly status: string }

/** A repository whose fallow prints this, and leaves what it was called with in the report. */
function repository(config: object, print: string) {
	const fallow = `#!/bin/sh\necho "$@ $NODE_OPTIONS" > called.txt\n${print}\n`
	const { project, git } = createRepository(config, {
		[ACTION]: CODE,
		[TEST]: '',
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
				file: ACTION,
				line: CODE.slice(0, CODE.indexOf(mutant.code)).split('\n').length,
				status: mutant.status,
				span: [start, start + Buffer.byteLength(mutant.code)],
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
	expect(reports(PASSED, [{ ...GUARD, status: 'no_coverage' }])).toMatchObject({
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
	const many = Array.from({ length: 23 }, () => ({ code: "'FORBIDDEN'", to: "''", status: 'no_coverage' }))
	const result = reports({ status: 'fail', observed: 1 }, many, 1)
	const [finding] = result.status === 'failed' ? result.findings : []
	expect(finding?.message.split('\n')).toHaveLength(22)
	expect(finding?.message).toContain('and 3 more')
})

it('skips a change without anything to break', () => {
	expect(reports({ status: 'skipped' }, [])).toMatchObject({ status: 'skipped', cause: 'notApplicable' })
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
})

it('skips what it has nothing to say about', () => {
	expect(summary(mutation(createProject({ kind: 'monorepo' }, {})))).toEqual(['skipped'])
	expect(mutation(createProject(BACKEND, {}))).toMatchObject({ reason: 'Nothing to check yet' })
	expect(mutation(createProject(BACKEND, { [TEST]: '' }))).toMatchObject({ status: 'skipped' })
})
