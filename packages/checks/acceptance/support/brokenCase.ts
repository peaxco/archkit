import { deepMerge, sharedBiome, toJsonText } from '../../src/lib/sharedConfigs.ts'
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

/** The check says what is missing. In a backend fallow sees as well that nothing runs the file. */
export const liveTestWithoutConfig = (...rules: readonly string[]): BrokenCase => ({
	name: 'a live test that nothing can run',
	files: {
		[`${USER}/schemas/__tests__/adding.live.test.ts`]:
			"import { expect, it } from 'vitest'\n\nit('adds', () => {\n	expect(1 + 1).toBe(2)\n})\n",
	},
	expected: ['setup/live-tests', ...rules],
})

/** In a folder where each file is one thing: an action, a component. */
export const notOneValue = (folder: string): BrokenCase[] => [
	unused(
		'a file of one thing that exports two values',
		`${USER}/${folder}/formatDate.ts`,
		'export const formatDate = (at: Date) => at.toISOString()\nexport const formatTime = (at: Date) => at.toTimeString()',
		'structure/more-than-one-export',
	),
	{
		name: 'a value not named after its file',
		files: { [`${USER}/${folder}/format.ts`]: 'export const formatDate = (at: Date) => at.toISOString()\n' },
		expected: ['biome/style/useFilenamingConvention', 'structure/export-name', UNUSED],
	},
]
