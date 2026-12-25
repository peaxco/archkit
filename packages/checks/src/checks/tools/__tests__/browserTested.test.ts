import { expect, it } from 'vitest'

import { createProject, FRONTEND, LIBRARY } from '../../../testing/createProject.ts'
import { browserTested } from '../browserTested.ts'

const FILES = {
	'src/observe.ts':
		"import { redact } from './redact.ts'\nexport { collect } from './collect.ts'\nexport { redact }\n",
	'src/collect.ts': "import type { Page } from './page.ts'\nexport const collect = (page: Page) => page\n",
	'src/page.ts': 'export type Page = string\nexport const blank = (page: Page) => page === ""\n',
	'src/redact.ts': 'export const redact = (text: string) => text\n',
	'src/unused.ts': 'export const unused = 1\n',
	'src/__tests__/observe.e2e.ts':
		"import { test } from '@playwright/test'\nimport { collect } from '../observe.ts'\ntest('collects', () => collect(''))\n",
	'src/__tests__/redact.test.ts': "import { redact } from '../redact.ts'\nredact('')\n",
}

const inSource = (kind: object, files: Readonly<Record<string, string>>) =>
	[...browserTested(createProject(kind, files))].filter(file => !file.includes('__tests__')).sort()

it('finds what only the browser tests of a library import, also through other files', () => {
	expect(inSource(LIBRARY, FILES)).toEqual(['src/collect.ts', 'src/observe.ts'])
})

it('leaves a file to the unit tests as soon as one of them leads to it', () => {
	const unit = "import { collect } from '../observe.ts'\ncollect('')\n"
	expect(inSource(LIBRARY, { ...FILES, 'src/__tests__/observe.test.ts': unit })).toEqual([])
})

it('finds nothing in an app, whose browser tests open its pages', () => {
	expect(inSource(FRONTEND, FILES)).toEqual([])
})

const STORY = "import { Card } from './Card.tsx'\nexport default { component: Card }\nexport const Basic = {}\n"
const STORIES = {
	'src/Card.tsx': "import { label } from './label.ts'\nexport const Card = () => label\n",
	'src/label.ts': "export const label = 'Card'\n",
	'src/Lost.tsx': 'export const Lost = () => null\n',
	'src/Card.stories.tsx': STORY,
}

it('takes the stories of a library for browser tests', () => {
	expect(inSource(LIBRARY, STORIES)).toEqual(['src/Card.stories.tsx', 'src/Card.tsx', 'src/label.ts'])
})

it('leaves what a unit test reaches through a story to the unit tests, but never the story itself', () => {
	const borrows = { 'src/__tests__/Card.test.tsx': "import { Basic } from '../Card.stories.tsx'\nBasic\n" }
	expect(inSource(LIBRARY, { ...STORIES, ...borrows })).toEqual(['src/Card.stories.tsx'])
})

it('finds nothing in an app with stories', () => {
	expect(inSource(FRONTEND, STORIES)).toEqual([])
})
