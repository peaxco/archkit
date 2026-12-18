import { deepMerge, sharedBiome, sharedTsconfig, toJsonText } from '../../src/lib/sharedConfigs.ts'
import type { Part } from '../../src/lib/sharedConfigs.ts'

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

/** biome.json as init wrote it for a project with these parts, with one of archkit's rules off. */
export const ruleSwitchedOff = (parts: readonly Part[]): BrokenCase => ({
	name: 'a shared rule switched off',
	files: {
		'biome.json': toJsonText(
			deepMerge({ root: true, ...sharedBiome(parts) }, { linter: { rules: { style: { noEnum: 'off' } } } }),
		),
	},
	expected: ['setup/biome'],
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
		['export const NUMBERS = {', ...Array.from({ length: 301 }, (_, index) => `\tn${index}: ${index},`), '}'].join(
			'\n',
		),
		'biome/style/noExcessiveLinesPerFile',
	),
	unused(
		'a domain nobody declared as a dependency',
		'src/domains/report/utils/count.ts',
		"import type { User } from '@/domains/user/index.ts'\n\nexport const count = (users: readonly User[]) => users.length",
		'fallow/boundary-violation',
	),
	unused(
		'a file that exports two values',
		`${USER}/utils/formatDate.ts`,
		'export const formatDate = (at: Date) => at.toISOString()\nexport const formatTime = (at: Date) => at.toTimeString()',
		'structure/more-than-one-export',
	),
	unused(
		'a value not named after its file',
		`${USER}/utils/format.ts`,
		'export const formatDate = (at: Date) => at.toISOString()',
		'structure/export-name',
	),
	unused(
		'a file that only passes a value on',
		`${USER}/utils/notReachable.ts`,
		"export { notReachable } from '@/utils/notReachable.ts'",
		'structure/export-from-elsewhere',
	),
	{
		name: 'code in the types-only index.ts',
		files: { 'src/domains/report/index.ts': 'export const LIMIT = 10\n' },
		expected: ['layers/index-is-types-only', UNUSED],
	},
	{
		name: 'a part of strict switched off',
		files: {
			'tsconfig.json': toJsonText(
				deepMerge(sharedTsconfig('configs/tsconfig.react.json'), {
					compilerOptions: { paths: { '@/*': ['./src/*'] }, noImplicitAny: false },
					include: ['src', '*.config.ts'],
				}),
			),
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
		files: { 'src/lib/dist/limit.ts': 'export const LIMIT = 10\n' },
		expected: ['structure/skipped-folder'],
	},
	{
		name: 'a commit hook that ignores failures',
		files: { '.husky/pre-commit': 'yarn archkit verify --fast || true\n' },
		expected: ['setup/gate-missing'],
	},
	unused(
		'a folder that is not part of the structure',
		`${USER}/helpers/trim.ts`,
		'export const trim = (text: string) => text.trim()',
		'structure/unknown-domain-folder',
	),
	unused(
		'an import() whose path is built while the code runs',
		`${USER}/utils/load.ts`,
		// Split, so that no linter takes it for a template that lost its backquotes.
		['export const load = (name: string) => import(`./$', '{name}.ts`)'].join(''),
		'layers/dynamic-import-path',
	),
]
