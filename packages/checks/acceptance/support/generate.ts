import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { z } from 'zod'

const PACKAGE = path.resolve(import.meta.dirname, '../..')
const EXAMPLES = path.resolve(PACKAGE, '../../examples')

const reportSchema = z.array(
	z.object({
		project: z.string(),
		results: z.array(
			z.object({
				status: z.enum(['passed', 'failed', 'skipped']),
				check: z.string(),
				findings: z.array(z.object({ rule: z.string(), file: z.string(), message: z.string() })).default([]),
			}),
		),
	}),
)

type Kind = 'backend' | 'frontend' | 'monorepo'

const generated = new Set<string>()

/** A project as a user gets it: init, install, first commit, then a branch. */
export function generate(kind: Kind, options: readonly string[] = []): string {
	const root = mkdtempSync(path.join(tmpdir(), `archkit-${kind}-`))
	generated.add(root)
	run(root, 'node', [path.join(PACKAGE, 'dist/cli.js'), 'init', kind, '--name', 'demo', ...options])
	run(root, 'git', ['init', '-q', '-b', 'main'])
	run(root, 'yarn', ['install'])
	commit(root, 'chore: start')
	run(root, 'git', ['switch', '-qc', 'feat/work'])
	return root
}

/** Each project takes up to 700 MB, so a few runs without this fill a disk. */
export function removeGenerated(): void {
	for (const root of generated) rmSync(root, { recursive: true, force: true })
	generated.clear()
}

/** Puts the example code of this repository into a generated project. */
export function addExample(root: string, kind: 'backend' | 'frontend'): void {
	if (kind === 'frontend') {
		run(root, 'yarn', ['add', 'react-hook-form', '@hookform/resolvers', 'xstate', '@xstate/react', 'valtio'])
	}
	cpSync(path.join(EXAMPLES, kind), root, { recursive: true })
	commit(root, 'feat: add the example')
}

/** Goes through the hooks, so a commit that the hooks refuse fails here. */
export function commit(root: string, message: string): void {
	run(root, 'git', ['add', '-A'])
	run(root, 'git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', 'commit', '-qm', message])
}

export function failures(root: string, stage: 'fast' | 'full'): string[] {
	const args = ['archkit', 'verify', '--json', ...(stage === 'fast' ? ['--fast'] : [])]
	const { stdout, stderr } = spawnSync('yarn', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
	if (!stdout.startsWith('[')) throw new Error(`verify gave no report:\n${stdout}\n${stderr}`)
	return reportSchema
		.parse(JSON.parse(stdout))
		.flatMap(({ project, results }) =>
			results.flatMap(({ findings }) =>
				findings.map(({ rule, file, message }) =>
					rule.endsWith('/failed') ? `${project}: ${rule} ${message}` : `${rule} ${file}`,
				),
			),
		)
}

export function run(root: string, command: string, args: readonly string[]): void {
	const { status, stdout, stderr } = spawnSync(command, args, { cwd: root, encoding: 'utf8' })
	if (status !== 0) throw new Error(`${command} ${args.join(' ')} failed in ${root}:\n${stdout}\n${stderr}`)
}
