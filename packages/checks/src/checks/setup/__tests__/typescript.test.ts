import { symlinkSync } from 'node:fs'
import path from 'node:path'

import { expect, it } from 'vitest'

import { createProject, FRONTEND } from '../../../testing/createProject.ts'
import { checkTypescript } from '../typescript.ts'

const REPOSITORY = path.resolve(import.meta.dirname, '../../../../../..')
const BASE = path.join(REPOSITORY, 'packages/checks/configs/tsconfig.node.json')

const messages = (config: object, files: Readonly<Record<string, string>> = {}, kind: object = FRONTEND) => {
	const tsconfig = JSON.stringify({ extends: BASE, include: ['src'], ...config })
	const project = createProject(kind, { 'tsconfig.json': tsconfig, 'src/a.ts': '', 'src/b/c.ts': '', ...files })
	// The real compiler: what it makes of a config is the point here.
	symlinkSync(path.join(REPOSITORY, 'node_modules'), path.join(project.root, 'node_modules'))
	return checkTypescript(project).map(({ file, message }) => `${file}: ${message}`)
}

it('accepts a project that only extends the shared config', () => {
	expect(messages({}, { 'src/generated/d.ts': '// @ts-nocheck' })).toEqual([])
})

it.each([
	['strict', { strict: false }, '"strict" is off.'],
	['a part of strict', { strictNullChecks: false }, '"strictNullChecks" is off.'],
	['the whole check', { noCheck: true }, '"noCheck" switches the type check off.'],
])('refuses to switch off %s', (_name, compilerOptions, message) => {
	expect(messages({ compilerOptions })).toEqual([`tsconfig.json: ${message}`])
})

it.each([
	[
		'anywhere',
		['ES2024', 'DOM'],
		['tsconfig.json: It has the types of the DOM, and this library says that it runs anywhere.'],
	],
	[
		'server',
		['ES2024', 'DOM.Iterable'],
		['tsconfig.json: It has the types of the DOM, and this library says that it runs on a server.'],
	],
	['anywhere', ['ES2024'], []],
	['browser', ['ES2024', 'DOM'], []],
])('for a library that runs %s with the types %j', (runsIn, lib, expected) => {
	expect(messages({ compilerOptions: { lib } }, {}, { kind: 'library', runsIn })).toEqual(expected)
})

it.each([{ include: ['src/a.ts'] }, { exclude: ['src/b'] }])('notices that %j leaves out a file', config => {
	expect(messages(config)).toEqual(['tsconfig.json: The type check leaves out src/b/c.ts.'])
})

it('wants scripts checked too, and leaves a config outside src alone', () => {
	const files = { 'scripts/smoke.ts': 'export const a = 1', 'other.config.ts': '' }
	expect(messages({}, files)).toEqual(['tsconfig.json: The type check leaves out scripts/smoke.ts.'])
	expect(messages({ include: ['src', 'scripts'] }, files)).toEqual([])
})

it('notices a script that switches its check off', () => {
	expect(messages({ include: ['src', 'scripts'] }, { 'scripts/smoke.ts': '// @ts-nocheck' })).toEqual([
		'scripts/smoke.ts: @ts-nocheck switches the type check off for this file.',
	])
})

it.each(['// @ts-nocheck: later', '/// @ts-nocheck', '/* @ts-nocheck */'])('notices %s', comment => {
	expect(messages({}, { 'src/a.ts': `\n${comment}\n` })).toEqual([
		'src/a.ts: @ts-nocheck switches the type check off for this file.',
	])
})

it.each(['// fallow-ignore-file security-sink -- only our scripts call it', '/* fallow-ignore-file */'])(
	'refuses %j, which hides what the file gains later too',
	comment => {
		expect(messages({}, { 'src/a.ts': `${comment}\nexport const a = 1` })).toEqual([
			'src/a.ts: fallow-ignore-file switches a fallow rule off for this whole file, also for what is added to it later.',
		])
	},
)

it.each([
	['circular-dependency -- they grew together', 'This comment hides files that import each other in a circle.'],
	[
		'unused-export, circular-dependency -- both are meant',
		'This comment hides files that import each other in a circle.',
	],
	['-- somebody has a reason for this', 'This comment names no rule, so it silences all of them for the next line.'],
	['', 'This comment names no rule, so it silences all of them for the next line.'],
])('refuses fallow-ignore-next-line %s', (rest, start) => {
	const code = `// fallow-ignore-next-line ${rest}\nexport const a = 1`
	expect(messages({}, { 'src/a.ts': code })).toEqual([expect.stringContaining(start)])
})

it('accepts a suppression of one line with its reason', () => {
	const code = '// fallow-ignore-next-line security-sink -- the path is our own constant\nexport const a = 1'
	expect(messages({}, { 'src/a.ts': code })).toEqual([])
})

it.each([
	'// @ts-expect-error',
	'/// @ts-expect-error: later',
	'/* @ts-expect-error */',
	'/**\n * @ts-expect-error\n */',
])('asks for the reason of %j', comment => {
	expect(messages({}, { 'src/a.ts': `${comment}\nexport const a: number = 'x'` })).toEqual([
		'src/a.ts: @ts-expect-error hides a type error, and nobody says why.',
	])
})

it.each(['// @ts-expect-error: the types of this library are wrong', "export const a = '// @ts-expect-error'"])(
	'accepts %s',
	code => {
		expect(messages({}, { 'src/a.ts': code })).toEqual([])
	},
)
