import { mkdirSync, rmSync } from 'node:fs'
import path from 'node:path'

import { expect, it } from 'vitest'

import { createProject, FRONTEND } from '../../testing/createProject.ts'
import { createRepository } from '../../testing/createRepository.ts'
import { isStory, isToolSetting, loadProject } from '../project.ts'

const COPY = '.claude/worktrees/x'
const FILES = { '.gitignore': 'out/\n.claude/worktrees/\n', 'src/a.ts': '', 'src/é.ts': '' }

it('leaves out what git ignores, and takes in what is not committed yet', () => {
	const { project, write } = createRepository(FRONTEND, FILES)
	for (const folder of ['out', `${COPY}/src`]) {
		mkdirSync(path.join(project.root, folder), { recursive: true })
	}
	write('out/b.ts', '')
	write(`${COPY}/biome.json`, '{}')
	write(`${COPY}/archkit.json`, '{}')
	write('src/new.ts', '')
	rmSync(path.join(project.root, 'src/a.ts'))
	expect(loadProject(project.root).files).toEqual(['.gitignore', 'archkit.json', 'src/new.ts', 'src/é.ts'])
})

it('leaves out another repository inside the project', () => {
	const { project, git, write } = createRepository(FRONTEND, { 'src/a.ts': '' })
	mkdirSync(path.join(project.root, 'copy'))
	git('init', '-q', 'copy')
	write('copy/biome.json', '{}')
	expect(loadProject(project.root).files).toEqual(['archkit.json', 'src/a.ts'])
})

it('reads the folder itself without git, or when git ignores all of it', () => {
	expect(createProject(FRONTEND, { 'src/a.ts': '' }).files).toEqual(['archkit.json', 'src/a.ts'])
	const { project } = createRepository(FRONTEND, {
		'.gitignore': 'tmp/\n',
		'tmp/app/archkit.json': JSON.stringify(FRONTEND),
		'tmp/app/src/a.ts': '',
	})
	expect(loadProject(path.join(project.root, 'tmp/app')).files).toEqual(['archkit.json', 'src/a.ts'])
})

it.each([
	['.storybook/main.ts', true],
	['.storybook/blocks/Colours.tsx', true],
	['vitest.config.ts', true],
	['vitest.stories.config.ts', true],
	['eslint.config.mjs', true],
	['vitest.setup.ts', true],
	['src/price.config.ts', false],
	['src/vitest.setup.ts', false],
	['src/.storybook/main.ts', false],
	['scripts/release.config.ts', false],
	['config.ts', false],
	['setup.ts', false],
	['price.setup.ts', false],
])('knows the settings of a tool, and no code: %s is one: %s', (file, isSetting) => {
	expect(isToolSetting(file)).toBe(isSetting)
})

it.each([
	['src/card/Card.stories.tsx', true],
	['src/card/card.stories.ts', true],
	['src/card/Card.tsx', false],
	['src/stories.ts', false],
	['src/card.stories.helpers.ts', false],
])('knows a story by its name: %s is one: %s', (file, isOne) => {
	expect(isStory(file)).toBe(isOne)
})
