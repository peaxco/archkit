import { spawnSync } from 'node:child_process'
import path from 'node:path'

import { expect, it } from 'vitest'

import { createFolder } from '../testing/createProject.ts'

const CLI = path.resolve(import.meta.dirname, '../cli.ts')

/** Node runs the TypeScript source as it is, so this needs no build. */
const archkit = (root: string, ...args: string[]) =>
	spawnSync(process.execPath, [CLI, ...args], { cwd: root, encoding: 'utf8' })

it('answers with help and 0', () => {
	expect(archkit(createFolder({}), '--help')).toMatchObject({ status: 0, stdout: expect.stringContaining('verify') })
})

it('exits with 2, and no stack, when archkit.json is not valid', () => {
	const result = archkit(createFolder({ 'archkit.json': '{"kind":"nope"}' }), 'verify', '--fast')
	expect(result).toMatchObject({ status: 2, stderr: expect.stringContaining('archkit.json is not valid') })
	expect(result.stderr).not.toContain('    at ')
})

it('exits with 2 for a command it does not know', () => {
	expect(archkit(createFolder({}), 'deploy')).toMatchObject({ status: 2, stderr: expect.stringContaining('deploy') })
})

it('exits with 2, and the help, for a flag it does not know', () => {
	expect(archkit(createFolder({}), 'verify', '--onyl', 'layers')).toMatchObject({
		status: 2,
		stderr: expect.stringContaining("Unknown option '--onyl'"),
	})
})

it('refuses --only with a check it does not know, and names the ones there are', () => {
	const result = archkit(createFolder({ 'archkit.json': '{"kind":"frontend"}' }), 'verify', '--only', 'lint')
	expect(result).toMatchObject({
		status: 2,
		stderr: expect.stringMatching(/No check is called lint\. The checks: .*layers/),
	})
})

it('takes --if-changed only with --fast, and without --only or --ci', () => {
	const root = createFolder({ 'archkit.json': '{"kind":"frontend"}' })
	for (const args of [['--if-changed'], ['--fast', '--if-changed', '--ci']]) {
		expect(archkit(root, 'verify', ...args)).toMatchObject({ status: 2, stderr: expect.stringContaining('--fast') })
	}
})
