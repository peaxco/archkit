import { expect, it } from 'vitest'

import { createProject, summary, WAKU } from '../../../testing/createProject.ts'
import { structure } from '../structure.ts'

const check = (files: Record<string, string>) => summary(structure(createProject(WAKU, files)))

/** A page, a feature, a route or a server function, with its test. */
const unit = (folder: string, index: string) => ({
	[`src/domains/draft/${folder}/${index}`]: '',
	[`src/domains/draft/${folder}/__tests__/works.test.ts`]: '',
})

it('accepts an app with a domain that has every folder', () => {
	const files = {
		'src/domains/draft/index.ts': '',
		'src/domains/draft/constants.ts': '',
		'src/domains/draft/actions/saveDraft.ts': '',
		'src/domains/draft/api/fetchDraft.ts': '',
		'src/domains/draft/components/DraftCard.tsx': '',
		'src/domains/draft/hooks/index.ts': '',
		'src/domains/draft/hooks/useDraft.ts': '',
		'src/domains/draft/models/draftTable.ts': '',
		'src/domains/draft/pages/index.ts': '',
		'src/domains/draft/schemas/draft.ts': '',
		'src/domains/draft/state/draftState.ts': '',
		'src/domains/draft/upstream/templates.ts': '',
		...unit('pages/DraftsPage', 'index.tsx'),
		...unit('features/DraftEditor', 'index.tsx'),
		...unit('routes/exportDraft', 'index.ts'),
		...unit('serverFunctions/sendDraft', 'index.ts'),
		'src/app/Root.tsx': '',
		'src/db/connect.ts': '',
		'src/lib/upstream/createUpstream.ts': '',
		'src/lib/upstream/index.ts': '',
		'src/env.ts': '',
		'src/publicEnv.ts': '',
		'src/router.ts': '',
		'src/waku.client.tsx': '',
		'src/waku.server.ts': '',
		'src/styles/main.css': '',
		'src/messages/en.json': '{}',
		'src/vite-env.d.ts': '',
	}
	expect(check(files)).toEqual(['passed'])
})

it('keeps code out of every other place in src', () => {
	const files = { 'src/server/session.ts': '', 'src/_setup/theme.tsx': '', 'src/layout.tsx': '' }
	expect(check(files)).toEqual([
		'structure/unknown-source-folder src/_setup/theme.tsx:1',
		'structure/unknown-source-folder src/layout.tsx:1',
		'structure/unknown-source-folder src/server/session.ts:1',
	])
	expect(check({ 'src/pages/index.tsx': '', 'src/components/Button.tsx': '' })).toEqual([
		'structure/layer-outside-domain src/components/Button.tsx:1',
		'structure/layer-outside-domain src/pages/index.tsx:1',
	])
})

it('wants the same of domains as in other apps', () => {
	expect(check({ 'src/domains/Draft/services/a.ts': '', 'src/domains/plan/helpers.ts': '' })).toEqual([
		'structure/unknown-domain-folder src/domains/Draft/services/a.ts:1',
		'structure/file-in-domain-root src/domains/plan/helpers.ts:1',
		'structure/folder-name src/domains/Draft:1',
	])
})

it('gives each page and server function a folder with tests, named as what it exports', () => {
	const files = {
		'src/domains/draft/pages/pricing/index.tsx': 'export const Prices = 1',
		'src/domains/draft/serverFunctions/SaveDraft/index.ts': '',
		'src/domains/draft/serverFunctions/sendDraft.ts': '',
	}
	expect(check(files)).toEqual([
		'structure/loose-unit-file src/domains/draft/serverFunctions/sendDraft.ts:1',
		'structure/missing-unit-tests src/domains/draft/pages/pricing:1',
		'structure/folder-name src/domains/draft/pages/pricing:1',
		'structure/missing-unit-tests src/domains/draft/serverFunctions/SaveDraft:1',
		'structure/folder-name src/domains/draft/serverFunctions/SaveDraft:1',
		'structure/export-name src/domains/draft/pages/pricing/index.tsx:1',
	])
})

it('refuses a folder called drizzle once there is a database, because tools skip it', () => {
	const files = { 'src/lib/drizzle/index.ts': '' }
	expect(check(files)).toEqual(['passed'])
	expect(summary(structure(createProject({ ...WAKU, database: true }, files)))).toEqual([
		'structure/skipped-folder src/lib/drizzle:1',
	])
})

it('takes browser tests of a whole domain, and none of one page', () => {
	const files = {
		...unit('pages/DraftsPage', 'index.tsx'),
		'src/domains/draft/__tests__/drafts.e2e.ts': '',
		'src/domains/draft/pages/DraftsPage/__tests__/opens.e2e.ts': '',
		'src/domains/draft/pages/__tests__/all.test.ts': '',
	}
	expect(check(files)).toEqual([
		'structure/e2e-place src/domains/draft/pages/DraftsPage/__tests__/opens.e2e.ts:1',
		'structure/tests-folder-place src/domains/draft/pages/__tests__/all.test.ts:1',
	])
})
