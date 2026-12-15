/** Files to add to the example project, and every rule that must fire. Anything more is noise for the reader. */
export type BrokenCase = {
	readonly name: string
	readonly files: Readonly<Record<string, string>>
	readonly expected: readonly string[]
}

export const USER = 'src/domains/user'
export const UNUSED = 'fallow/unused-file'

/** A file nothing imports is reported as unused as well. That is right, so these cases expect both. */
export const unused = (name: string, file: string, code: string, ...rules: readonly string[]): BrokenCase => ({
	name,
	files: { [file]: `${code}\n` },
	expected: [UNUSED, ...rules],
})

export const STRAY_TEST = {
	[`${USER}/schemas/userSchema.test.ts`]:
		"import { expect, it } from 'vitest'\n\nit('adds', () => {\n	expect(1 + 1).toBe(2)\n})\n",
}

export const readsEnvironment = (code: string, ...rules: readonly string[]) =>
	unused(
		'reading the environment outside src/env.ts',
		`${USER}/utils/mode.ts`,
		`export const mode = () => ${code}`,
		'layers/environment',
		...rules,
	)

export const SHARED: readonly BrokenCase[] = [
	unused(
		'a boolean field that can grow a third value',
		`${USER}/types/row.ts`,
		'export type Row = { readonly isHighlighted: boolean }',
		'biome/plugin',
	),
	unused(
		'a boolean in a schema that can grow a third value',
		`${USER}/schemas/rowSchema.ts`,
		"import { z } from 'zod'\n\nexport const rowSchema = z.object({ isHighlighted: z.boolean().default(false) })",
		'biome/plugin',
	),
	unused(
		'a switch that silently ignores a new status',
		`${USER}/utils/label.ts`,
		[
			"export function label(status: 'on' | 'off'): string {",
			'	switch (status) {',
			"		case 'on':",
			"			return 'On'",
			'		default:',
			"			return 'Off'",
			'	}',
			'}',
		].join('\n'),
		'biome/plugin',
	),
	unused(
		'a type assertion',
		`${USER}/utils/read.ts`,
		'export const read = (value: unknown) => value as string',
		'biome/nursery/noUnsafeTypeAssertion',
	),
	unused(
		'any',
		`${USER}/utils/read.ts`,
		'export const read = (value: any): unknown => value',
		'biome/suspicious/noExplicitAny',
	),
	unused(
		'an enum',
		`${USER}/types/color.ts`,
		"export enum Color {\n	Red = 'red',\n}",
		'biome/style/noEnum',
		'types/TS1294',
	),
	unused(
		'a suppression without a reason',
		`${USER}/utils/read.ts`,
		'// biome-ignore lint/suspicious/noExplicitAny:\nexport const read = (value: any): unknown => value',
		'biome/suspicious/noExplicitAny',
		'biome/suppressions/parse',
	),
	unused(
		'console',
		`${USER}/utils/say.ts`,
		"export const say = () => console.log('hi')",
		'biome/suspicious/noConsole',
	),
	unused(
		'a file that is too long',
		`${USER}/constants/numbers.ts`,
		Array.from({ length: 301 }, (_, index) => `export const n${index} = ${index}`).join('\n'),
		'biome/style/noExcessiveLinesPerFile',
	),
	unused(
		'a domain nobody declared as a dependency',
		'src/domains/report/utils/count.ts',
		"import type { User } from '#src/domains/user/index.ts'\n\nexport const count = (users: readonly User[]) => users.length",
		'fallow/boundary-violation',
	),
	{
		name: 'code in the types-only index.ts',
		files: { 'src/domains/report/index.ts': 'export const LIMIT = 10\n' },
		expected: ['layers/index-is-types-only', UNUSED],
	},
	{
		name: 'a shared rule switched off',
		files: {
			'biome.json': [
				'{',
				'	"root": true,',
				'	"extends": ["archkit/configs/biome.base.json"],',
				'	"linter": { "rules": { "style": { "noEnum": "off" } } }',
				'}',
				'',
			].join('\n'),
		},
		expected: ['setup/biome'],
	},
	{
		name: 'a part of strict switched off',
		files: {
			'tsconfig.json': [
				'{',
				'	"extends": "archkit/configs/tsconfig.react.json",',
				'	"compilerOptions": { "noImplicitAny": false },',
				'	"include": ["src", "*.config.ts"]',
				'}',
				'',
			].join('\n'),
		},
		expected: ['setup/typescript'],
	},
	unused(
		'a file that switches its type check off',
		`${USER}/constants/limit.ts`,
		"// @ts-nocheck\nexport const LIMIT: number = 'ten'",
		'setup/typescript',
	),
	unused(
		'a type error hidden without a reason',
		`${USER}/constants/limit.ts`,
		"// @ts-expect-error\nexport const LIMIT: number = 'ten'",
		'setup/typescript',
	),
	unused(
		'JSON that nothing checks',
		`${USER}/utils/read.ts`,
		'export const read = (text: string): string[] => JSON.parse(text)',
		'layers/unchecked-value',
	),
	unused(
		'a file type that our checks do not read',
		`${USER}/constants/limit.mts`,
		'export const LIMIT = 10',
		'structure/file-type',
	),
	{
		name: 'a folder that tools skip',
		files: { 'src/lib/drizzle/limit.ts': 'export const LIMIT = 10\n' },
		expected: ['structure/skipped-folder'],
	},
	{
		name: 'a commit hook that ignores failures',
		files: { '.husky/pre-commit': 'yarn archkit verify --fast || true\n' },
		expected: ['setup/config'],
	},
	unused(
		'a folder that is not part of the structure',
		`${USER}/helpers/trim.ts`,
		'export const trim = (text: string) => text.trim()',
		'structure/unknown-domain-folder',
	),
]
