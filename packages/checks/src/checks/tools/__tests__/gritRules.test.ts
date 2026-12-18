import { mkdirSync, realpathSync, symlinkSync } from 'node:fs'
import path from 'node:path'

import { expect, it } from 'vitest'

import { run } from '../../../lib/run.ts'
import { sharedPlugins } from '../../../lib/sharedConfigs.ts'
import { createFolder } from '../../../testing/createProject.ts'
import { parseBiome } from '../parsers.ts'

const PACKAGE = path.resolve(import.meta.dirname, '../../../..')
const BIOME = path.resolve(PACKAGE, '../../node_modules/.bin/biome')
/** Every app's plugins, where archkit keeps them. */
const CONFIG = JSON.stringify({
	root: true,
	vcs: { enabled: false },
	plugins: [...sharedPlugins(['backend', 'frontend', 'database']).keys()].map(
		name => `./node_modules/@peax/archkit/configs/grit/${name}`,
	),
})
const BAD = 'export type Bad = { isBad: boolean }'

/** The lines on which one of our own Biome rules fires. */
function reported(file: string, code: string): number[] {
	// macOS reaches its temporary folder through a link, and Biome reports the real path.
	const root = realpathSync(createFolder({ 'biome.json': CONFIG, [file]: code, 'bad.ts': BAD }))
	mkdirSync(path.join(root, 'node_modules'))
	mkdirSync(path.join(root, 'node_modules/@peax'), { recursive: true })
	symlinkSync(PACKAGE, path.join(root, 'node_modules/@peax/archkit'))
	const result = run(root, BIOME, ['lint', '--only=plugin', '--reporter=github', '.'])
	if (result.status === 'missing') {
		throw new Error('Biome is not installed')
	}
	const findings = parseBiome(result.output, root)
	// Without this, a rule that doesn't load would look like code without problems.
	expect(findings.filter(finding => finding.file === 'bad.ts')).toHaveLength(1)
	return findings.filter(finding => finding.file === file).map(({ line }) => line)
}

it.each(['isRed: boolean', 'isRed?: boolean', 'isRed: boolean | null', "isRed: 'maybe' | boolean", 'isRed: true'])(
	'finds a boolean that can grow: %s',
	field => {
		expect(reported('a.ts', `export type Row = { ${field} }`)).toEqual([1])
	},
)

it.each([
	'isRed: (id: string) => boolean',
	'isRed(id: string): boolean',
	'isRed: { on: boolean }',
	"isRed: 'yes' | 'no'",
])('accepts what is not a boolean field: %s', field => {
	expect(reported('a.ts', `export type Row = { ${field} }`)).toEqual([])
})

it.each([
	['a.ts', 'export type Row = { unavailable?: boolean; id: string; unavailableReason?: string }'],
	['a.ts', 'export type Row = { inner: { disabled: boolean; disabledReason: string } }'],
	['a.ts', 'export interface Row { readonly disabledReason: string; readonly disabled: boolean }'],
	['a.ts', 'export const row = z.object({ disabled: z.boolean(), disabledReason: z.string().optional() })'],
])('finds a boolean beside the reason for it: %s %s', (file, code) => {
	expect(reported(file, code)).toEqual([1])
})

it.each([
	'export type Row = { unavailable: boolean; otherReason: string }',
	"export type Row = { state: 'off'; stateReason: string }",
	'export type Row = { disabledReason: string; inner: { disabled: boolean } }',
	'export const row = z.object({ disabledReason: z.string(), inner: z.object({ disabled: z.boolean() }) })',
	'export type Row = { unavailable: boolean }\nexport type Other = { unavailableReason: string }',
	'export const row = z.object({ disabled: z.boolean(), reason: z.string() })',
])('accepts a boolean without a reason of its own: %s', code => {
	expect(reported('a.ts', code)).toEqual([])
})

const TYPES = 'src/domains/user/types/row.ts'
const SCHEMA = 'src/domains/user/schemas/rowSchema.ts'

it.each([
	[TYPES, 'export type Row = { readonly native?: boolean }'],
	[TYPES, 'export interface Row { native?: boolean | undefined }'],
	['src/domains/user/index.ts', 'export type Row = { native?: boolean; id: string }'],
	[SCHEMA, 'export const row = z.object({ native: z.boolean().optional() })'],
	[SCHEMA, "export const row = z.object({ native: z.boolean().nullish().describe('Sent as it is') })"],
])('finds a boolean that may be missing: %s %s', (file, code) => {
	expect(reported(file, code)).toEqual([1])
})

it.each([
	[TYPES, 'export type Row = { native: boolean; name?: string; check?: () => boolean }'],
	[TYPES, "export type Row = { native?: 'yes' | 'no' }"],
	['src/domains/user/components/Row.tsx', 'type Props = { native?: boolean }'],
	['src/lib/client/index.ts', 'export type Options = { native?: boolean }'],
	[SCHEMA, 'export const row = z.object({ native: z.boolean(), name: z.string().optional() })'],
	[SCHEMA, 'export const row = z.object({ native: z.boolean().optional().default(false) })'],
	[SCHEMA, 'export const row = z.object({ native: z.boolean().optional().transform(Boolean) })'],
	['src/domains/user/__tests__/row.test.ts', 'const row = z.object({ native: z.boolean().optional() })'],
])('accepts what has two answers, or is an option: %s %s', (file, code) => {
	expect(reported(file, code)).toEqual([])
})

const switchOn = (value: string, inside: string, end: string) => `switch (${value}) {\ncase 'x':\n${inside}\n${end}\n}`
const DEFAULT = (value: string) => `default: return notReachable(${value})`

it('wants a notReachable from each switch, also when one is inside another', () => {
	const complete = switchOn('b', '', DEFAULT('b'))
	const inFunction = (code: string) => `export function f(a, b) {\n${code}\n}`
	expect(reported('a.js', inFunction(switchOn('a', complete, DEFAULT('a'))))).toEqual([])
	expect(reported('a.js', inFunction(switchOn('a', complete, '')))).toEqual([2])
	expect(reported('a.js', inFunction(switchOn('a', switchOn('b', '', ''), DEFAULT('a'))))).toEqual([4])
})

it.each(['handleSubmit', 'event => handleSubmit(event)', 'handleSubmit()', 'save'])(
	'finds a form that is not sent through react-hook-form: %s',
	handler => {
		expect(reported('a.tsx', `export const F = () => <form onSubmit={${handler}}><p /></form>`)).toEqual([1])
	},
)

it.each([
	'handleSubmit(save)',
	'form.handleSubmit(save, showProblem)',
	'handleSubmit(async ({ name }) => { await save(name) })',
	'event => void handleSubmit(save)(event)',
])('accepts a form that uses react-hook-form: %s', handler => {
	expect(reported('a.tsx', `export const F = () => <form noValidate onSubmit={${handler}}><p /></form>`)).toEqual([])
})
