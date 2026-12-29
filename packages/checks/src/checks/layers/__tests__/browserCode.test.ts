import path from 'node:path'

import { expect, it } from 'vitest'

import { loadProject } from '../../../lib/project.ts'
import { createMonorepo } from '../../../testing/createMonorepo.ts'
import { summary, WAKU } from '../../../testing/createProject.ts'
import { createTypedProject, TSCONFIG } from '../../../testing/createTypedProject.ts'
import { layers } from '../layers.ts'

const SERVER = {
	'src/env.ts': 'export const env = 1',
	'src/db/connect.ts': 'export const connect = 1',
	'src/domains/draft/models/drafts.ts': 'export const drafts = 1\nexport type Row = { id: string }',
}

const check = (files: Record<string, string>) => summary(layers(createTypedProject(WAKU, { ...SERVER, ...files })))

it("refuses server code in a file with 'use client', wherever it is", () => {
	const files = {
		'src/app/Theme.tsx': `'use client'\nimport { env } from '../env.ts'\nexport const Theme = env`,
		'src/lib/chart/Chart.tsx': `'use client'\nimport { connect } from '../../db/connect.ts'\nexport const Chart = connect`,
	}
	expect(check(files)).toEqual([
		'layers/server-code-in-browser src/app/Theme.tsx:2',
		'layers/server-code-in-browser src/lib/chart/Chart.tsx:2',
	])
})

it("refuses it also in a page with 'use client'", () => {
	const files = {
		'src/domains/draft/pages/DraftPage/index.tsx': `'use client'\nimport { load } from '../../actions/load.ts'\nexport const DraftPage = load`,
		'src/domains/draft/actions/load.ts': `import { drafts } from '../models/drafts.ts'\nexport const load = drafts`,
	}
	expect(check(files)).toEqual(['layers/server-code-in-browser src/domains/draft/pages/DraftPage/index.tsx:2'])
})

it('follows the imports from there, and names the file that brings the server code in', () => {
	const files = {
		'src/domains/draft/features/Editor/index.tsx': `'use client'\nimport { price } from '@/utils/price.ts'\nexport const Editor = price`,
		'src/utils/price.ts': `import { tax } from './tax.ts'\nexport const price = tax`,
		'src/utils/tax.ts': `import { env } from '../env.ts'\nexport const tax = env`,
	}
	expect(check(files)).toEqual(['layers/server-code-in-browser src/utils/tax.ts:1'])
})

it('finds the file behind an import with a query', () => {
	const files = {
		'src/app/Fonts.tsx': `'use client'\nimport url from './fonts.css?url'\nimport { env } from '../env.ts?raw'\nexport const Fonts = [url, env]`,
		'src/app/fonts.css': '',
	}
	expect(check(files)).toEqual(['layers/server-code-in-browser src/app/Fonts.tsx:3'])
})

it('takes the folders of the browser for browser code, also without the directive', () => {
	const files = {
		'src/domains/draft/components/Card.tsx': `import { env } from '@/env.ts'\nexport const Card = env`,
	}
	expect(check(files)).toEqual(['layers/server-code-in-browser src/domains/draft/components/Card.tsx:1'])
})

it('reports what the layers refuse only once', () => {
	const files = {
		'src/domains/draft/components/Card.tsx': `'use client'\nimport { drafts } from '../models/drafts.ts'\nexport const Card = drafts`,
	}
	expect(check(files)).toEqual(['layers/direction src/domains/draft/components/Card.tsx:2'])
})

it('accepts types, server functions and what the server shares', () => {
	const files = {
		'src/lib/chart/Chart.tsx': `'use client'
import type { Row } from '@/domains/draft/models/drafts.ts'
import { limit } from '@/utils/limit.ts'
export const Chart = (row: Row) => [row, limit]`,
		'src/utils/limit.ts': 'export const limit = 1',
		'src/domains/draft/actions/save.ts': `import { limit } from '@/utils/limit.ts'\nimport { drafts } from '../models/drafts.ts'\nexport const save = () => [limit, drafts]`,
		'src/domains/draft/serverFunctions/saveDraft/index.ts': `'use server'\nimport { save } from '../../actions/save.ts'\nexport const saveDraft = async () => save()`,
		'src/domains/draft/features/Editor/index.tsx': `'use client'\nimport { saveDraft } from '../../serverFunctions/saveDraft/index.ts'\nexport const Editor = saveDraft`,
	}
	expect(check(files)).toEqual(['passed'])
})

const usesLibrary = (runsIn: string, file: string, start = '') => {
	const root = createMonorepo(['shared'], {
		'site/archkit.json': JSON.stringify(WAKU),
		'site/tsconfig.json': TSCONFIG,
		[`site/${file}`]: `${start}import { a } from '@demo/shared/src/a.ts'\nexport const b = a`,
		'shared/package.json': '{"name":"@demo/shared"}',
		'shared/archkit.json': JSON.stringify({ kind: 'library', runsIn }),
		'shared/src/a.ts': 'export const a = 1',
	})
	return summary(layers(loadProject(path.join(root, 'site'))))
}

it.each([
	['server', 'src/domains/draft/actions/save.ts'],
	['server', 'src/domains/draft/pages/DraftsPage/index.tsx'],
	['server', 'src/lib/log/log.ts'],
	['browser', 'src/domains/draft/pages/DraftsPage/index.tsx'],
	['browser', 'src/domains/draft/features/Editor/index.tsx'],
	['browser', 'src/app/Root.tsx'],
	['anywhere', 'src/domains/draft/models/drafts.ts'],
])('accepts a library that runs in this place: %s in %s', (runsIn, file) => {
	expect(usesLibrary(runsIn, file)).toEqual(['passed'])
})

it.each([
	['server', 'src/domains/draft/features/Editor/index.tsx', ''],
	['server', 'src/app/Theme.tsx', `'use client'; `],
	['browser', 'src/domains/draft/actions/save.ts', ''],
	['browser', 'src/lib/log/log.ts', ''],
])('refuses a library that runs elsewhere: %s in %s', (runsIn, file, start) => {
	expect(usesLibrary(runsIn, file, start)).toEqual([`layers/library-runs-elsewhere ${file}:1`])
})
