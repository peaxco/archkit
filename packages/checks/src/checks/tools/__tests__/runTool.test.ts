import { tmpdir } from 'node:os'

import { expect, it } from 'vitest'

import { createRepository } from '../../../testing/createRepository.ts'
import { TOOLS } from '../catalog.ts'
import { runCommand, runTool } from '../runTool.ts'

const CHANGES = TOOLS.find(tool => tool.check === 'changes') ?? expect.unreachable('the catalog has no changes check')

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
