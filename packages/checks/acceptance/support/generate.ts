import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { z } from 'zod'

export const PACKAGE = path.resolve(import.meta.dirname, '../..')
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

export const AUTHOR = ['-c', 'user.name=Test', '-c', 'user.email=test@example.com']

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

type ExampleKind = 'backend' | 'frontend' | 'waku' | 'library'

const EXAMPLE_FLAGS = { backend: '--backend --database', frontend: '--frontend', waku: '--waku --database' } as const
/** What the examples use beyond the packages that a new project has. */
const EXAMPLE_PACKAGES = {
	backend: [],
	frontend: ['react-hook-form', '@hookform/resolvers', 'xstate', '@xstate/react', 'valtio'],
	waku: ['react-hook-form', '@hookform/resolvers'],
} as const

/** The example in examples/<kind>, copied onto the kind of project it was written for. */
export function exampleProject(kind: ExampleKind): string {
	if (kind === 'library') {
		return libraryProject()
	}
	const root = generate(EXAMPLE_FLAGS[kind])
	addExample(root, kind)
	return root
}

const manifestSchema = z.looseObject({ devDependencies: z.record(z.string(), z.string()) })

/** Added to a monorepo as its README says, beside two apps and their contracts. */
function libraryProject(): string {
	const root = generate('--monorepo --backend --frontend')
	const library = addLibrary(root, 'pricing')
	rmSync(path.join(library, 'src'), { recursive: true })
	cpSync(path.join(EXAMPLES, 'library'), library, { recursive: true })
	// Its property tests need a package that a new library doesn't have. The contracts have the version for it.
	const file = path.join(library, 'package.json')
	const manifest = manifestSchema.parse(JSON.parse(readFileSync(file, 'utf8')))
	const tested = manifestSchema.parse(
		JSON.parse(readFileSync(path.join(root, 'packages/contracts/package.json'), 'utf8')),
	)
	const propertyTests = { '@fast-check/vitest': tested.devDependencies['@fast-check/vitest'] ?? '' }
	manifest.devDependencies = { ...propertyTests, ...manifest.devDependencies }
	writeFileSync(file, `${JSON.stringify(manifest, null, '\t')}\n`)
	run(root, 'yarn', ['install'])
	run(root, 'yarn', ['archkit', 'sync'])
	commit(root, 'feat(pricing): add the library')
	return root
}

/** init --library at the root of a monorepo. */
export function addLibrary(root: string, name: string): string {
	run(root, 'yarn', ['archkit', 'init', '--library', '--runs-in', 'anywhere', '--name', name])
	run(root, 'yarn', ['install'])
	return path.join(root, 'packages', name)
}

function addExample(root: string, kind: keyof typeof EXAMPLE_PACKAGES): void {
	const packages = EXAMPLE_PACKAGES[kind]
	if (packages.length > 0) {
		run(root, 'yarn', ['add', ...packages])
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

export type DomainKind = 'backend' | 'backend-database' | 'frontend' | 'waku' | 'waku-database'

type Edit = readonly [anchor: string, replacement: string]
/** The app's own files that a domain is connected in. */
type Connections = Readonly<Record<string, readonly Edit[]>>

const ROUTE_IMPORT = [
	'import type { AppEnv }',
	"import { orderItemRoutes } from '@/domains/orderItem/routes/index.ts'\nimport type { AppEnv }",
] as const

const ROUTES: Connections = {
	'src/app/mountRoutes.ts': [
		ROUTE_IMPORT,
		['mountRoutes(_app:', 'mountRoutes(app:'],
		['\n}\n', "\n\tapp.route('/orderItem', orderItemRoutes)\n}\n"],
	],
}

const FEATURES: Connections = {
	'src/app/App.tsx': [
		[
			'export function App',
			"import { OrderItemOverview } from '@/domains/orderItem/features/index.ts'\n\nexport function App",
		],
		['\t\t</main>', '\t\t\t<OrderItemOverview id="b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11" />\n\t\t</main>'],
	],
}

const PAGES: Connections = {
	'src/router.ts': [
		[
			"import { createPages } from 'waku'\n",
			"import { createPages } from 'waku'\n\nimport { OrderItemPage } from '@/domains/orderItem/pages/index.ts'\n",
		],
		['\t]),', "\t\tcreatePage({ render: 'dynamic', path: '/orderItem/[id]', component: OrderItemPage }),\n\t]),"],
	],
}

/** Another service, orders, which the domain reads from. */
const UPSTREAM: Connections = {
	'src/env.ts': [['\tLOG_LEVEL:', '\tORDERS_URL: z.url(),\n\tLOG_LEVEL:']],
	'.env.example': [['LOG_LEVEL', 'ORDERS_URL=http://localhost:3001\nLOG_LEVEL']],
	'.env.test': [['LOG_LEVEL', 'ORDERS_URL=http://localhost:9\nLOG_LEVEL']],
	'src/types/services.ts': [
		[
			"import type { Logger } from '@/lib/logger/index.ts'\n",
			"import type { Logger } from '@/lib/logger/index.ts'\nimport type { Upstream } from '@/lib/upstream/index.ts'\n",
		],
		['{ readonly log: Logger }', '{ readonly log: Logger; readonly orders: Upstream }'],
	],
	'src/app/createServices.ts': [
		[
			"import { createLogger } from '@/lib/logger/index.ts'\n",
			"import { createLogger } from '@/lib/logger/index.ts'\nimport { createUpstream } from '@/lib/upstream/index.ts'\n",
		],
		['{ readonly LOG_LEVEL: LogLevel }', '{ readonly LOG_LEVEL: LogLevel; readonly ORDERS_URL: string }'],
		[
			'\treturn Promise.resolve({ services: { log: createLogger(settings.LOG_LEVEL) }, close: () => Promise.resolve() })',
			'\tconst services = { log: createLogger(settings.LOG_LEVEL), orders: createUpstream(settings.ORDERS_URL) }\n\treturn Promise.resolve({ services, close: () => Promise.resolve() })',
		],
	],
	'src/testing/createTestServices.ts': [
		[
			"import { createLogger } from '@/lib/logger/index.ts'\n",
			"import { createLogger } from '@/lib/logger/index.ts'\nimport { createUpstream } from '@/lib/upstream/index.ts'\n",
		],
		[
			"{ log: createLogger('silent') }",
			"{ log: createLogger('silent'), orders: createUpstream('http://orders.test') }",
		],
	],
}

const CONNECTIONS: Readonly<Record<DomainKind, Connections>> = {
	backend: ROUTES,
	'backend-database': ROUTES,
	frontend: FEATURES,
	waku: { ...PAGES, ...UPSTREAM },
	'waku-database': {
		...PAGES,
		'src/app/mountRoutes.ts': [
			ROUTE_IMPORT,
			['mountRoutes(_api:', 'mountRoutes(api:'],
			['\n}\n', "\n\tapi.route('/orderItem', orderItemRoutes)\n}\n"],
		],
	},
}

/**
 * A first domain, orderItem, with its tests, connected to the app's own files as a person would do it. Each anchor must
 * be found once, so a template that changed shape fails here instead of being replaced.
 */
export function addDomain(app: string, kind: DomainKind): void {
	cpSync(path.join(DOMAINS, kind), app, { recursive: true })
	for (const [file, edits] of Object.entries(CONNECTIONS[kind])) {
		const target = path.join(app, file)
		writeFileSync(target, edits.reduce(replaceOnce, readFileSync(target, 'utf8')))
	}
	if (kind.endsWith('-database')) {
		run(app, 'yarn', ['drizzle-kit', 'generate'])
	}
}

function replaceOnce(text: string, [anchor, replacement]: Edit): string {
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
	// With -T it also works inside a workspace, where archkit isn't installed.
	const args = ['run', '-T', 'archkit', 'verify', '--json', ...(stage === 'fast' ? ['--fast'] : [])]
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
