import path from 'node:path'

import { expect, it } from 'vitest'

import { createFolder } from '../../testing/createProject.ts'
import { outputOf, run } from '../run.ts'

it('prefers the tools a project installed itself', () => {
	const root = createFolder({ 'node_modules/.bin/git': '#!/bin/sh\necho local' })
	run(root, 'chmod', ['+x', 'node_modules/.bin/git'])
	expect(outputOf(root, 'git', [])).toBe('local')
})

it('hides NODE_ENV, which would change what a build produces', () => {
	expect(process.env['NODE_ENV']).toBe('test')
	expect(outputOf(createFolder({}), 'sh', ['-c', 'echo "[$NODE_ENV]"'])).toBe('[]')
})

it('says when a tool is missing', () => {
	expect(run(createFolder({}), 'no-such-tool', [])).toEqual({ status: 'missing', command: 'no-such-tool' })
})

it('keeps warnings out of what a command answered', () => {
	const command = ['-c', 'echo "warning: CRLF" >&2; echo abc123'] as const
	expect(outputOf(createFolder({}), 'sh', command)).toBe('abc123')
	expect(run(createFolder({}), 'sh', command)).toMatchObject({ output: expect.stringContaining('warning: CRLF') })
})

it('says why a command could not start', () => {
	const root = createFolder({ 'node_modules/.bin/tool': 'not executable' })
	expect(run(root, path.join(root, 'node_modules/.bin/tool'), [])).toMatchObject({
		exitCode: 1,
		output: expect.stringContaining('EACCES'),
	})
})

it('stops a command that takes longer than it may, and says so', () => {
	const result = run(createFolder({}), 'sh', ['-c', 'echo waiting; sleep 5'], {}, 200)
	expect(result).toMatchObject({ status: 'finished', timedOut: true, output: expect.stringContaining('was stopped') })
	expect(result).not.toMatchObject({ exitCode: 0 })
})

it('also stops what the command started, which would hold its output open', () => {
	const result = run(createFolder({}), 'sh', ['-c', 'sleep 30 & echo $!; wait'], {}, 300)
	expect(result).toMatchObject({ timedOut: true, output: expect.stringContaining('was stopped') })
	const started = Number(result.status === 'finished' ? result.stdout : '')
	expect(() => process.kill(started, 0)).toThrow(expect.objectContaining({ code: 'ESRCH' }))
})

it('runs a command under a time limit as it would run without one', () => {
	const root = createFolder({})
	expect(run(root, 'sh', ['-c', 'echo out; echo err >&2; exit 3'], {}, 5000)).toMatchObject({
		exitCode: 3,
		stdout: 'out\n',
		output: 'out\nerr\n',
		timedOut: false,
	})
	expect(run(root, 'no-such-tool', [], {}, 5000)).toEqual({ status: 'missing', command: 'no-such-tool' })
})
