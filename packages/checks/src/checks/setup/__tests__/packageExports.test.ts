import { expect, it } from 'vitest'

import { createLibrary } from '../../../testing/createLibrary.ts'
import { createProject, LIBRARY } from '../../../testing/createProject.ts'
import { setup } from '../setup.ts'

const problems = (config: object, files: Readonly<Record<string, string>>, rule: string) => {
	const result = setup(config === LIBRARY ? createLibrary(files) : createProject(config, files))
	return result.status === 'failed'
		? result.findings.filter(finding => finding.rule === rule).map(({ message }) => message)
		: []
}

const withExports = (exports: unknown) => {
	const files = { 'package.json': JSON.stringify({ name: 'demo', exports }), 'src/index.ts': 'export const a = 1' }
	return problems(LIBRARY, files, 'setup/package-exports')
}

it.each([
	['one file', './src/index.ts'],
	['names and conditions', { '.': { types: './dist/index.d.ts', default: './src/index.ts' } }],
	['what a build makes of src', { '.': './dist/index.js' }],
	['a private path', { '.': './src/index.ts', './inside/*': null }],
])('accepts exports with %s', (_name, exports) => {
	expect(withExports(exports)).toEqual([])
})

it.each([
	['no exports', undefined, 'It has no "exports", so others can import any file of this library.'],
	['a file that is gone', { './b': './src/b.ts' }, '"exports" names ./src/b.ts, and there is no such file.'],
	['nothing in src', {}, '"exports" leads to no file in src/.'],
])('refuses %s', (_name, exports, message) => {
	expect(withExports(exports)).toEqual([message])
})

it("isn't content with a file that only a script names", () => {
	const manifest = {
		name: 'demo',
		exports: './lib/gone.js',
		scripts: { typecheck: 'tsc -p .', build: 'node src/a.ts' },
	}
	const files = { 'package.json': JSON.stringify(manifest), 'src/a.ts': 'export const a = 1', 'tsconfig.json': '{}' }
	expect(problems(LIBRARY, files, 'setup/package-exports')).toEqual(['"exports" leads to no file in src/.'])
})

it("isn't content with a test that .fallowrc.json names", () => {
	const files = {
		'package.json': '{ "name": "demo", "exports": "./lib/gone.js" }',
		'.fallowrc.json': '{ "entry": ["src/**/__tests__/*.e2e.ts"] }',
		'src/__tests__/open.e2e.ts': 'export const a = 1',
	}
	expect(problems(LIBRARY, files, 'setup/package-exports')).toEqual(['"exports" leads to no file in src/.'])
})

const withCommands = (manifest: object) => {
	const files = {
		'package.json': JSON.stringify({ name: 'demo', ...manifest }),
		'scripts/build.ts': "import { a } from '../src/a.ts'\n\na()",
		'src/a.ts': 'export const a = () => 1',
	}
	return problems(LIBRARY, files, 'setup/package-exports')
}

it.each([
	['by name', { 'acme-build': './scripts/build.ts' }],
	['without ./', { 'acme-build': 'scripts/build.ts' }],
	['one file', './scripts/build.ts'],
	['that a build writes', { 'acme-build': './dist/build.js' }],
])('accepts a library with only commands: %s', (_name, bin) => {
	expect(withCommands({ exports: {}, bin })).toEqual([])
})

it.each([
	['no commands', { exports: {}, bin: {} }, '"exports" leads to no file in src/.'],
	[
		'a command that is gone',
		{ exports: {}, bin: { 'acme-build': './scripts/build.ts', 'acme-test': './scripts/test.ts' } },
		'"bin" names ./scripts/test.ts, and there is no such file.',
	],
	[
		'commands without exports',
		{ bin: { 'acme-build': './scripts/build.ts' } },
		'It has no "exports", so others can import any file of this library.',
	],
	[
		'commands beside exports that lead nowhere',
		{ exports: './lib/gone.js', bin: { 'acme-build': './scripts/build.ts' } },
		'"exports" leads to no file in src/.',
	],
])('refuses a library with %s', (_name, manifest, message) => {
	expect(withCommands(manifest)).toEqual([message])
})

it('leaves the exports of contracts alone', () => {
	expect(problems({ kind: 'contracts' }, { 'package.json': '{"name":"demo"}' }, 'setup/package-exports')).toEqual([])
})

it('wants boundaries in fallow only once the library has domains', () => {
	const files = { '.fallowrc.json': '{}' }
	const domains = { ...files, 'src/domains/price/index.ts': 'export type Price = number' }
	expect(problems(LIBRARY, files, 'setup/fallow')).not.toContain('It has no boundaries.')
	expect(problems(LIBRARY, domains, 'setup/fallow')).toContain('It has no boundaries.')
})
