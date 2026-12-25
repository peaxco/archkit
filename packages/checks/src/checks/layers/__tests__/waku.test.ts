import { expect, it } from 'vitest'

import { summary, WAKU } from '../../../testing/createProject.ts'
import { createTypedProject } from '../../../testing/createTypedProject.ts'
import { layers } from '../layers.ts'

const check = (files: Record<string, string>) => summary(layers(createTypedProject(WAKU, files)))

const DRAFT = {
	'src/domains/draft/models/drafts.ts': 'export const drafts = 1',
	'src/domains/draft/upstream/templates.ts': 'export const templates = 1',
	'src/domains/draft/actions/index.ts': `export { getDrafts } from './getDrafts.ts'`,
	'src/domains/draft/actions/getDrafts.ts': `import { drafts } from '../models/drafts.ts'
import { templates } from '../upstream/templates.ts'
export const getDrafts = () => drafts + templates`,
	'src/domains/draft/serverFunctions/saveDraft/index.ts': `'use server'
import { getDrafts } from '../../actions/getDrafts.ts'
export async function saveDraft(input: unknown) {
	const user = userSchema.parse(input)
	return [user, getDrafts()]
}`,
	'src/domains/draft/features/index.ts': `export { DraftEditor } from './DraftEditor/index.tsx'`,
	'src/domains/draft/features/DraftEditor/index.tsx': `'use client'
import { saveDraft } from '../../serverFunctions/saveDraft/index.ts'
export const DraftEditor = () => saveDraft(null)`,
	'src/domains/draft/pages/index.ts': `export { DraftsPage } from './DraftsPage/index.tsx'`,
	'src/domains/draft/pages/DraftsPage/index.tsx': `import { getDrafts } from '../../actions/getDrafts.ts'
import { DraftEditor } from '../../features/DraftEditor/index.tsx'
export const DraftsPage = () => [getDrafts(), DraftEditor]`,
	'src/router.ts': `import { createPages } from 'waku'
import { DraftsPage } from './domains/draft/pages/index.ts'
export const router = createPages(DraftsPage)`,
	'src/waku.server.ts': `import adapter from 'waku/adapters/cloudflare'
import { router } from './router.ts'
export default adapter(router)`,
}

it('accepts a page, a server function and a feature that calls it', () => {
	expect(check(DRAFT)).toEqual(['passed'])
})

it('keeps the order of the layers', () => {
	const files = {
		...DRAFT,
		'src/domains/draft/pages/DraftsPage/index.tsx': `import { drafts } from '../../models/drafts.ts'\nexport const DraftsPage = () => drafts`,
		'src/domains/draft/components/Card.tsx': `import { saveDraft } from '../serverFunctions/saveDraft/index.ts'\nexport const Card = saveDraft`,
		'src/domains/draft/features/DraftList/index.tsx': `import { getDrafts } from '../../actions/getDrafts.ts'\nexport const DraftList = getDrafts`,
	}
	expect(check(files)).toEqual([
		'layers/direction src/domains/draft/components/Card.tsx:1',
		'layers/direction src/domains/draft/features/DraftList/index.tsx:1',
		'layers/direction src/domains/draft/pages/DraftsPage/index.tsx:1',
	])
})

it('lets a page put several domains together, and other folders use only their own kind', () => {
	const both = `import { getDrafts } from '@/domains/draft/actions/index.ts'
import { DraftEditor } from '@/domains/draft/features/index.ts'
export const both = [getDrafts, DraftEditor]`
	const files = (file: string) => ({ ...DRAFT, [`src/domains/home/${file}`]: both })
	expect(check(files('pages/HomePage/index.tsx'))).toEqual(['passed'])
	expect(check(files('actions/getHome.ts'))).toEqual([
		'layers/cross-domain-code src/domains/home/actions/getHome.ts:2',
	])
	expect(check(files('serverFunctions/a/helper.ts'))).toEqual([
		'layers/cross-domain-code src/domains/home/serverFunctions/a/helper.ts:1',
		'layers/cross-domain-code src/domains/home/serverFunctions/a/helper.ts:2',
	])
})

it('says who may use the public code of another domain', () => {
	const file = `import { DraftEditor } from '@/domains/draft/features/index.ts'\nexport const load = DraftEditor`
	const result = layers(createTypedProject(WAKU, { ...DRAFT, 'src/domains/home/actions/load.ts': file }))
	expect(result.status === 'failed' && result.findings.map(({ message }) => message)).toEqual([
		"Only features/ and pages/ may use another domain's features, except for the schemas in its schemas/index.ts.",
	])
})

it('keeps the pages of a domain for the app', () => {
	const page = `import { DraftsPage } from '@/domains/draft/pages/index.ts'\nexport const HomePage = DraftsPage`
	expect(check({ ...DRAFT, 'src/domains/home/pages/HomePage/index.tsx': page })).toEqual([
		'layers/pages-are-for-the-app src/domains/home/pages/HomePage/index.tsx:1',
	])
})

it.each([
	['src/lib/list.ts', `import { getRequest } from 'waku/router/server'\nexport const read = getRequest`],
	['src/lib/list.ts', `import { getEnv, Link } from 'waku'\nexport const read = [getEnv, Link]`],
	['src/lib/list.ts', `import * as waku from 'waku'\nexport const read = waku`],
	['src/domains/draft/actions/a.ts', `export { getContext } from 'waku/internals'`],
])("keeps Waku's server in src/app: %s", (file, code) => {
	expect(check({ ...DRAFT, [file]: code })).toEqual([`layers/waku-outside-app ${file}:1`])
})

it.each([
	['src/app/requestScope.ts', `import { getRequest } from 'waku/router/server'\nexport const read = getRequest`],
	['src/env.ts', `import { getEnv } from 'waku'\nexport const env = getEnv`],
	[
		'src/lib/list.ts',
		`import { Link } from 'waku'\nimport { ErrorBoundary } from 'waku/router/client'\nexport const a = [Link, ErrorBoundary]`,
	],
	['src/lib/list.ts', `import type { Handler } from 'waku/server'\nexport const a = (b: Handler) => b`],
])('accepts Waku in %s', (file, code) => {
	expect(check({ ...DRAFT, [file]: code })).toEqual(['passed'])
})

it('applies the rules for requests, environment and Hono', () => {
	const files = {
		...DRAFT,
		'src/domains/draft/actions/a.ts': `import { Hono } from 'hono'\nexport const a = () => [Hono, fetch('/a')]`,
		'src/domains/draft/routes/exportDraft/index.ts': `export const exportDraft = () => {\n\ttry { return 1 } catch { return 2 }\n}`,
		'src/lib/upstream/createUpstream.ts': `export const load = () => [fetch('/a'), caches.open('a')]`,
		'src/lib/http/request.ts': `export const load = () => fetch('/a')`,
		'src/lib/cache.ts': `export const load = () => caches.open('a')`,
		'src/lib/settings.ts': `export const load = () => import.meta.env`,
		'src/publicEnv.ts': `export const publicEnv = import.meta.env`,
	}
	expect(check(files)).toEqual([
		'layers/hono-outside-routes src/domains/draft/actions/a.ts:1',
		'layers/route-try-catch src/domains/draft/routes/exportDraft/index.ts:2',
		'layers/request-outside-http src/domains/draft/actions/a.ts:2',
		'layers/cache-outside-upstream src/lib/cache.ts:1',
		'layers/environment src/lib/settings.ts:1',
	])
})
