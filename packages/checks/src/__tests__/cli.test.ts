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
