import { realpathSync } from 'node:fs'
import path from 'node:path'

import { expect, it } from 'vitest'

import { run } from '../../../lib/run.ts'
import { sharedBiome } from '../../../lib/sharedConfigs.ts'
import { createFolder } from '../../../testing/createProject.ts'
import { parseBiome } from '../parsers.ts'
import type { Part } from '../../../lib/sharedConfigs.ts'

const BIOME = path.resolve(import.meta.dirname, '../../../../../../node_modules/.bin/biome')
const CODE = 'export default { title: 1 }\n'

/** The files in which archkit's settings for these parts refuse a default export. */
function refused(files: readonly string[], parts: readonly Part[]): string[] {
	const config = JSON.stringify({ ...sharedBiome(parts), root: true, vcs: { enabled: false }, plugins: [] })
	// macOS reaches its temporary folder through a link, and Biome reports the real path.
	const root = realpathSync(
		createFolder({ 'biome.json': config, ...Object.fromEntries(files.map(file => [file, CODE])) }),
	)
	// Not with --only, which leaves the overrides out.
	const result = run(root, BIOME, ['lint', '--max-diagnostics=200', '--reporter=github', '.'])
	if (result.status === 'missing') {
		throw new Error('Biome is not installed')
	}
	return parseBiome(result.output, root)
		.filter(({ rule }) => rule === 'biome/style/noDefaultExport')
		.map(({ file }) => file)
		.sort()
}

it('allows a library in a browser the default exports that Storybook reads, and no others', () => {
	const read = [
		'.storybook/main.ts',
		'.storybook/preview.tsx',
		'packages/cards/.storybook/main.ts',
		'packages/cards/src/card/Card.stories.tsx',
		'src/card.stories.ts',
	]
	const others = [
		'.storybook/theme.ts',
		'src/.stories/card.ts',
		'src/card.ts',
		'src/main.ts',
		'src/preview.tsx',
		'src/stories.ts',
		'tools/card.stories.ts',
	]
	const files = ['vitest.config.ts', ...read, ...others]
	expect(refused(files, ['library-browser'])).toEqual(others)
	expect(refused(files, ['frontend'])).toEqual([...read, ...others].sort())
})
