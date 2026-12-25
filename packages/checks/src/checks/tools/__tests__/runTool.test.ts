import { tmpdir } from 'node:os'

import { expect, it } from 'vitest'

import { BACKEND, createProject, FRONTEND, LIBRARY, WAKU } from '../../../testing/createProject.ts'
import { createRepository } from '../../../testing/createRepository.ts'
import { TOOLS } from '../catalog.ts'
import { appliesTo, runCommand, runTool } from '../runTool.ts'

const CHANGES = TOOLS.find(tool => tool.check === 'changes') ?? expect.unreachable('the catalog has no changes check')
/** Reads what a stand-in for fallow prints. */
const READ_CHANGES = { ...CHANGES, runWith: null }

const READING = {
	parse: null,
	emptyRun: null,
	unavailable: null,
	install: 'yarn install',
	runAloneWith: 'yarn',
} as const

it('says how to run a failed command alone, quoting what a shell would read itself', () => {
	const result = runCommand('bundleSize', tmpdir(), 'sh', ['-c', 'echo broken && exit 3'], {
		...READING,
		runAloneWith: 'yarn exec',
	})
	expect(result).toMatchObject({
		status: 'failed',
		findings: [{ message: 'broken', fix: "Run it alone: yarn exec sh -c 'echo broken && exit 3'" }],
	})
})

it('runs a program of its own without yarn', () => {
	const result = runCommand('visual', tmpdir(), 'sh', ['-c', 'exit 1'], { ...READING, runAloneWith: null })
	expect(result).toMatchObject({ findings: [{ fix: "Run it alone: sh -c 'exit 1'" }] })
})

it('skips, as for a missing tool, when the command says that something outside the project is missing', () => {
	const script = 'echo Starting; echo Docker is not running. Start it.; exit 1'
	const result = runCommand('visual', tmpdir(), 'sh', ['-c', script], {
		...READING,
		unavailable: /^Docker is not running.*$/m,
	})
	expect(result).toEqual({
		status: 'skipped',
		check: 'visual',
		cause: 'toolMissing',
		reason: 'Docker is not running. Start it.',
	})
})

it('passes a change whose only weakening is in the fallow config, which the setup check guards', () => {
	const line = 'weakened-tests:.fallowrc.json:0:added-suppression error -> warn,severity=error,kind=rule-severity'
	expect(runCommand('changes', tmpdir(), 'sh', ['-c', `echo '${line}'; exit 1`], READ_CHANGES)).toEqual({
		status: 'passed',
		check: 'changes',
	})
})

it('passes when what is left after the fallow config is a warning, such as an added suppression', () => {
	const lines = [
		'weakened-tests:.fallowrc.json:83:boundaries.coverage.allowUnmatched + scripts/*,severity=error,kind=ignore-pattern',
		'added-suppression:scripts/smoke.ts:41:fallow-ignore,severity=warn',
	]
	const result = runCommand(
		'changes',
		tmpdir(),
		'sh',
		['-c', `printf '%s\\n' ${lines.map(l => `'${l}'`).join(' ')}; exit 1`],
		READ_CHANGES,
	)
	expect(result).toEqual({ status: 'passed', check: 'changes' })
})

it('still fails on weakened tests', () => {
	const lines = [
		'weakened-tests:.fallowrc.json:0:added-suppression error -> warn,severity=error,kind=rule-severity',
		'weakened-tests:src/__tests__/a.test.ts:4:it.skip added,severity=error,kind=skip-only',
	]
	const result = runCommand(
		'changes',
		tmpdir(),
		'sh',
		['-c', `printf '%s\\n' ${lines.map(l => `'${l}'`).join(' ')}; exit 1`],
		READ_CHANGES,
	)
	expect(result).toMatchObject({
		status: 'failed',
		findings: [{ rule: 'fallow/weakened-tests', file: 'src/__tests__/a.test.ts' }],
	})
})

it('skips the review of a change that starts the project, where every line is new', () => {
	const { git, write, commit, project } = createRepository({ kind: 'backend', runtime: 'node', database: false }, {})
	git('rm', '-q', 'archkit.json')
	commit()
	git('switch', '-qc', 'chore/start')
	write('archkit.json', JSON.stringify(project.config))
	commit()
	expect(runTool(CHANGES, project)).toEqual({
		status: 'skipped',
		check: 'changes',
		cause: 'notApplicable',
		reason: 'This change starts the project, so there is no earlier version of it',
	})
})

it('reports a command that hangs as timed out, with how to run it alone', () => {
	const result = runCommand('e2e', tmpdir(), 'sh', ['-c', 'echo stuck; sleep 5'], {
		...READING,
		timeoutMinutes: 0.005,
	})
	expect(result).toMatchObject({
		status: 'failed',
		findings: [
			{ rule: 'e2e/timed-out', message: expect.stringContaining('stuck'), fix: expect.stringContaining('sh -c') },
		],
	})
})

it('gives every tool a time limit, shorter for the ones a commit waits for', () => {
	for (const tool of TOOLS) {
		expect(tool.timeoutMinutes).toBeLessThanOrEqual(tool.stage === 'fast' ? 5 : 15)
	}
})

const WAITING = 'unused-re-export:src/lib/http/index.ts:2:request'
const fallowSays = (line: string, files: Record<string, string>, kind: object = FRONTEND) => {
	const fallow = TOOLS.find(tool => tool.check === 'fallow') ?? expect.unreachable('the catalog has no fallow check')
	const tool = { ...fallow, command: 'sh', args: ['-c', `echo '${line}'; exit 1`] }
	return runTool(tool, createProject(kind, files)).status
}

it('lets code in src/lib wait for the first domain, and nothing else', () => {
	expect(fallowSays(WAITING, { 'src/domains/.gitkeep': '' })).toBe('passed')
	expect(fallowSays(WAITING, { 'src/domains/user/index.ts': '' })).toBe('failed')
	expect(fallowSays('unused-export:src/app/a.ts:2:a', {})).toBe('failed')
	expect(fallowSays('unused-file:src/lib/a.ts', {})).toBe('failed')
	// A library may never have a domain.
	expect(fallowSays(WAITING, {}, LIBRARY)).toBe('failed')
})

it.each([
	['upstream', 'upstream'],
	['validation', 'routes'],
	['answer', 'serverFunctions'],
])('lets src/lib/%s of a Waku app wait for the first domain with %s', (folder, user) => {
	const unused = `unused-file:src/lib/${folder}/index.ts`
	const other = { 'src/domains/user/actions/getUser.ts': '' }
	expect(fallowSays(unused, other, WAKU)).toBe('passed')
	expect(fallowSays(unused, { ...other, [`src/domains/user/${user}/a.ts`]: '' }, WAKU)).toBe('failed')
	expect(fallowSays(unused, other, BACKEND)).toBe('failed')
	expect(fallowSays('unused-file:src/lib/errors/index.ts', other, WAKU)).toBe('failed')
})

it('takes a helper in src/testing for used when only the tests and stories of a library use it', () => {
	const only = (file: string) => `test-only-export:${file}:1:width`
	expect(fallowSays(only('src/testing/width.ts'), {}, LIBRARY)).toBe('passed')
	expect(fallowSays(only('src/width.ts'), {}, LIBRARY)).toBe('failed')
	expect(fallowSays('unused-export:src/testing/width.ts:1:width', {}, LIBRARY)).toBe('failed')
	expect(fallowSays(only('src/testing/width.ts'), {}, FRONTEND)).toBe('failed')
})

it('runs the end-to-end tests of a library too', () => {
	const e2e = TOOLS.find(tool => tool.check === 'e2e') ?? expect.unreachable('the catalog has no e2e check')
	const library = createProject(LIBRARY, { 'src/__tests__/banner.e2e.ts': '' })
	expect(appliesTo(e2e, library)).toBe(true)
	expect(runTool({ ...e2e, command: 'sh', args: ['-c', 'exit 1'] }, library).status).toBe('failed')
})

it('wants no test of an index.ts that only passes names on', () => {
	const line = 'untested-file:src/lib/a/index.ts'
	const list = "export { a } from './a.ts'\nexport type { A } from './a.ts'"
	expect(fallowSays(line, { 'src/lib/a/index.ts': list })).toBe('passed')
	expect(fallowSays(line, { 'src/lib/a/index.ts': `${list}\nexport const b = 1` })).toBe('failed')
	expect(fallowSays('untested-file:src/lib/a.ts', { 'src/lib/a.ts': list })).toBe('failed')
})

it.each(['fallow', 'changes'])("leaves fallow's guess at untested complexity to the coverage check: %s", check => {
	const tool = TOOLS.find(one => one.check === check) ?? expect.unreachable(`the catalog has no ${check} check`)
	const complex = (exceeded: string) =>
		`high-complexity:src/a.ts:2:pick:cyclomatic=9,cognitive=8,severity=high,exceeded=${exceeded},crap=90.0`
	const print = (line: string) =>
		runCommand(check, tmpdir(), 'sh', ['-c', `echo '${line}'; exit 1`], { ...tool, runWith: null })
	expect(print(complex('crap'))).toEqual({ status: 'passed', check })
	for (const limits of ['cyclomatic', 'cyclomatic+crap', 'cognitive+crap']) {
		expect(print(complex(limits))).toMatchObject({ findings: [{ rule: 'fallow/high-complexity' }] })
	}
})

it('lets a package be there only for its rules, and still reports any other that nobody uses', () => {
	const project = createProject({ ...FRONTEND, rulesFrom: ['@acme/browser'] }, {})
	const read = (...lines: readonly string[]) => {
		const tool = TOOLS.find(one => one.check === 'fallow') ?? expect.unreachable('the catalog has no fallow check')
		return runTool({ ...tool, command: 'sh', args: ['-c', `printf '${lines.join('\\n')}'; exit 1`] }, project)
	}
	expect(read('unused-dep:package.json:3:@acme/browser')).toEqual({ status: 'passed', check: 'fallow' })
	expect(read('unused-devdep:package.json:3:@acme/browser')).toEqual({ status: 'passed', check: 'fallow' })
	expect(read('unused-dep:package.json:3:@acme/browser', 'unused-dep:package.json:4:other')).toMatchObject({
		findings: [{ rule: 'fallow/unused-dep', message: 'other' }],
	})
})
