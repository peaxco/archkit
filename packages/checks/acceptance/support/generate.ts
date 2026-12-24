import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { z } from 'zod'

import { toJsonText } from '../../src/lib/sharedConfigs.ts'

const PACKAGE = path.resolve(import.meta.dirname, '../..')
const EXAMPLES = path.resolve(PACKAGE, '../../examples')
const DOMAINS = path.resolve(import.meta.dirname, '../domains')

const reportSchema = z.object({
	schemaVersion: z.literal(1),
	projects: z.array(
		z.object({
			project: z.string(),
			results: z.array(
				z.object({
					status: z.enum(['passed', 'failed', 'skipped', 'crashed']),
					check: z.string(),
					findings: z
						.array(z.object({ rule: z.string(), file: z.string(), message: z.string() }))
						.default([]),
					error: z.string().optional(),
				}),
			),
		}),
	),
})

const AUTHOR = ['-c', 'user.name=Test', '-c', 'user.email=test@example.com']

const generated = new Set<string>()

/** A project as a user gets it: init with these flags, install archkit's package, first commit, then a branch. */
export function generate(flags: string): string {
	const root = mkdtempSync(path.join(tmpdir(), 'archkit-'))
	generated.add(root)
	run(root, 'node', [path.join(PACKAGE, 'dist/cli.js'), 'init', ...flags.split(' '), '--name', 'demo'])
	run(root, 'git', ['init', '-q', '-b', 'main'])
	run(root, 'sh', [path.join(PACKAGE, 'scripts/usePacked.sh')])
	run(root, 'yarn', ['install'])
	// The hooks refuse commits on main, so the very first one skips them, as the README says.
	run(root, 'git', ['add', '-A'])
	run(root, 'git', [...AUTHOR, 'commit', '--no-verify', '-qm', 'chore(repo): start'])
	run(root, 'git', ['switch', '-qc', 'feat/work'])
	return root
}

/** Each project takes up to 700 MB, so a few runs without this fill a disk. */
export function removeGenerated(): void {
	for (const root of generated) {
		rmSync(root, { recursive: true, force: true })
	}
	generated.clear()
}

type ExampleKind = 'backend' | 'frontend' | 'library'

/** The example in examples/<kind>, copied onto the kind of project it was written for. */
export function exampleProject(kind: ExampleKind): string {
	if (kind === 'library') {
		return libraryProject()
	}
	const root = generate(kind === 'backend' ? '--backend --database' : '--frontend')
	addExample(root, kind)
	return root
}

const manifestSchema = z.looseObject({ name: z.string(), dependencies: z.unknown() })

/** The library is a package beside two apps and their contracts, whose configs it shares. */
function libraryProject(): string {
	const root = generate('--monorepo --backend --frontend')
	const contracts = path.join(root, 'packages/contracts')
	const library = path.join(root, 'packages/pricing')
	cpSync(path.join(EXAMPLES, 'library'), library, { recursive: true })
	for (const file of ['tsconfig.json', 'vitest.config.ts']) {
		cpSync(path.join(contracts, file), path.join(library, file))
	}
	const read = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8'))
	const { dependencies: _zod, ...manifest } = manifestSchema.parse(read(path.join(contracts, 'package.json')))
	const { entry: _entry, ...fallow } = z.looseObject({}).parse(read(path.join(contracts, '.fallowrc.json')))
	const domains = z.looseObject({}).parse(read(path.join(PACKAGE, 'configs/fallow.library-domains.json')))
	const write = (file: string, value: object) => writeFileSync(path.join(library, file), toJsonText(value))
	write('package.json', { ...manifest, name: '@demo/pricing', exports: { '.': './src/index.ts' } })
	write('.fallowrc.json', { ...fallow, ...domains })
	run(root, 'yarn', ['install'])
	commit(root, 'feat(pricing): add the library')
	return root
}

function addExample(root: string, kind: 'backend' | 'frontend'): void {
	if (kind === 'frontend') {
		run(root, 'yarn', ['add', 'react-hook-form', '@hookform/resolvers', 'xstate', '@xstate/react', 'valtio'])
	}
	cpSync(path.join(EXAMPLES, kind), root, { recursive: true })
	commit(root, 'feat(example): add the example')
}

/** A project made by an eval's own script, in a fresh folder, as the eval runner would. */
export function scaffold(script: string): string {
	const root = mkdtempSync(path.join(tmpdir(), 'archkit-eval-'))
	generated.add(root)
	run(root, 'bash', [script])
	return root
}

export type DomainKind = 'backend' | 'backend-database' | 'frontend'

const ROUTES = {
	file: 'src/app/mountRoutes.ts',
	edits: [
		[
			'import type { AppEnv }',
			"import { orderItemRoutes } from '@/domains/orderItem/routes/index.ts'\nimport type { AppEnv }",
		],
		['mountRoutes(_app:', 'mountRoutes(app:'],
		['\n}\n', "\n\tapp.route('/orderItem', orderItemRoutes)\n}\n"],
	],
} as const

const FEATURES = {
	file: 'src/app/App.tsx',
	edits: [
		[
			'export function App',
			"import { OrderItemOverview } from '@/domains/orderItem/features/index.ts'\n\nexport function App",
		],
		['\t\t</main>', '\t\t\t<OrderItemOverview id="b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11" />\n\t\t</main>'],
	],
} as const

/**
 * A first domain, orderItem, with its tests, connected to the app's own files as a person would do it. Each anchor must
 * be found once, so a template that changed shape fails here instead of being replaced.
 */
export function addDomain(app: string, kind: DomainKind): void {
	cpSync(path.join(DOMAINS, kind), app, { recursive: true })
	const { file, edits } = kind === 'frontend' ? FEATURES : ROUTES
	const target = path.join(app, file)
	writeFileSync(target, edits.reduce(replaceOnce, readFileSync(target, 'utf8')))
	if (kind === 'backend-database') {
		run(app, 'yarn', ['drizzle-kit', 'generate'])
	}
}

function replaceOnce(text: string, [anchor, replacement]: readonly [string, string]): string {
	if (text.split(anchor).length !== 2) {
		throw new Error(`"${anchor}" is not in the template once:\n${text}`)
	}
	return text.replace(anchor, replacement)
}

/** Goes through the hooks, so a commit that the hooks refuse fails here. */
export function commit(root: string, message: string): void {
	run(root, 'git', ['add', '-A'])
	run(root, 'git', [...AUTHOR, 'commit', '-qm', message])
}

export function failures(root: string, stage: 'fast' | 'full'): string[] {
	const args = ['archkit', 'verify', '--json', ...(stage === 'fast' ? ['--fast'] : [])]
	const { stdout, stderr } = spawnSync('yarn', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
	if (!stdout.startsWith('{')) {
		throw new Error(`verify gave no report:\n${stdout}\n${stderr}`)
	}
	return reportSchema
		.parse(JSON.parse(stdout))
		.projects.flatMap(({ project, results }) =>
			results.flatMap(({ check, findings, error }) => [
				...(error === undefined ? [] : [`${project}: ${check}/crashed ${error}`]),
				...findings.map(({ rule, file, message }) =>
					rule.endsWith('/failed') ? `${project}: ${rule} ${message}` : `${rule} ${file}`,
				),
			]),
		)
}

export function run(root: string, command: string, args: readonly string[]): void {
	const { status, stdout, stderr } = spawnSync(command, args, { cwd: root, encoding: 'utf8' })
	if (status !== 0) {
		throw new Error(`${command} ${args.join(' ')} failed in ${root}:\n${stdout}\n${stderr}`)
	}
}
