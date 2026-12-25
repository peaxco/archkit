import { expect, it } from 'vitest'

import { createTestApi } from '@/testing/createTestApi.ts'
import { signIn } from '@/testing/signIn.ts'

import { draftTable } from '../../../models/draftTable.ts'

const ID = 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11'
const ADA = 'c41d9a3e-7b2f-4e8a-b5c6-1a9e3d7f2b04'

const apiWithDraft = async () => {
	const { request, scope } = await createTestApi()
	await scope.services.db.insert(draftTable).values({ id: ID, ownerId: ADA, subject: 'News', body: 'Hello' })
	return { request, scope }
}

it('lets the owner download it as text', async () => {
	const { request, scope } = await apiWithDraft()
	await signIn(scope, ADA)
	const response = await request(`/api/draft/${ID}/export`)
	expect(response.headers.get('Content-Disposition')).toBe('attachment; filename="draft.txt"')
	expect(await response.text()).toBe('News\n\nHello\n')
})

it('refuses a caller without a session, and an ID that is none', async () => {
	const { request, scope } = await apiWithDraft()
	const refused = await request(`/api/draft/${ID}/export`)
	expect({ status: refused.status, body: await refused.json() }).toEqual({
		status: 401,
		body: { code: 'UNAUTHENTICATED' },
	})
	await signIn(scope, ADA)
	expect((await request('/api/draft/42/export')).status).toBe(422)
})
