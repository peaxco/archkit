import path from 'node:path'

import { expect, it } from 'vitest'

import { createFolder } from '../../../testing/createProject.ts'
import { exportsOf } from '../exportsOf.ts'

const TYPES = 'export declare const send: () => void'
const OLD = { 'dist/a.d.ts': 'export declare const old: 1', 'dist/a.js': 'export const old = 1' }
const DIST = { types: './dist/a.d.ts', import: './dist/a.js' }

type Files = Readonly<Record<string, string>>

/** Puts the package where a registry's packages are, or where one of this repository is. */
function read(place: string, manifest: object, files: Files) {
	const all = { 'package.json': JSON.stringify({ name: '@acme/server', ...manifest }), ...files }
	const root = createFolder(
		Object.fromEntries(Object.entries(all).map(([file, text]) => [path.posix.join(place, file), text])),
	)
	const result = exportsOf(path.join(root, place), '@acme/server')
	return result.status === 'read' ? [...result.names] : result.status
}

const installed = (manifest: object, files: Files) => read('node_modules/@acme/server', manifest, files)
const workspace = (manifest: object, files: Files) => read('packages/server', manifest, files)
const entry = (conditions: object) => ({ exports: { '.': conditions } })

it('reads the types of an installed package, also when it names a source that it does not ship', () => {
	const files = { 'dist/a.d.ts': TYPES, 'dist/a.js': 'export const send = 1' }
	expect(installed(entry(DIST), files)).toEqual(['send'])
	expect(installed(entry({ source: './src/a.ts', ...DIST }), files)).toEqual(['send'])
})

it.each([
	['first', { source: './src/a.ts', ...DIST }],
	['after the types', { ...DIST, source: './src/a.ts' }],
	['inside another condition', { import: { types: './dist/a.d.ts', source: './src/a.ts', default: './dist/a.js' } }],
])('reads the source of a workspace that names it %s, without a build and with an old one', (_, conditions) => {
	expect(workspace(entry(conditions), { 'src/a.ts': TYPES })).toEqual(['send'])
	expect(workspace(entry(conditions), { 'src/a.ts': TYPES, ...OLD })).toEqual(['send'])
})

it('follows export * into the types of CommonJS, and through a path of the tsconfig', () => {
	const types = { 'dist/a.d.cts': "export * from './b.cjs'", 'dist/b.d.cts': TYPES }
	expect(installed(entry({ types: './dist/a.d.cts' }), types)).toEqual(['send'])
	const source = {
		'src/a.ts': "export * from '@/send'",
		'src/send.ts': TYPES,
		'tsconfig.json': '{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }',
	}
	expect(workspace(entry({ source: './src/a.ts' }), source)).toEqual(['send'])
})

it.each([
	['exports.send = () => {}', {}],
	['module.exports = { send() {} }', {}],
	['module.exports = {}', { 'index.d.ts': 'declare const all: { send(): void }\nexport = all' }],
])("doesn't know what CommonJS exports: %s", (code, types) => {
	expect(installed({ main: 'index.js' }, { 'index.js': code, ...types })).toBe('unknown')
})

it('knows that a module has no other exports than it names', () => {
	expect(installed(entry(DIST), { 'dist/a.d.ts': 'export default function send(): void' })).toEqual([])
	expect(installed(entry(DIST), { 'dist/a.d.ts': "export * from './gone.js'" })).toEqual([])
	expect(installed(entry(DIST), {})).toBe('missing')
})
