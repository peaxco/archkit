import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'

import { runInScope } from '@/lib/request/index.ts'
import { createTestScope } from '@/testing/createTestScope.ts'
import { signIn } from '@/testing/signIn.ts'

import { draftTable } from '../../../models/draftTable.ts'
import { DraftPage } from '../DraftPage.tsx'

const OPEN = 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11'
const SENT = '0b9d3a52-6c1f-4e7b-8d24-5a3e9f1c7b60'
const ADA = 'c41d9a3e-7b2f-4e8a-b5c6-1a9e3d7f2b04'
const GRACE = '7d2e6f10-3b4a-4c5d-9e8f-6a7b8c9d0e1f'

const show = async (id: string, userId: string | null) => {
	const { scope, done } = await createTestScope()
	const draft = { ownerId: ADA, subject: 'News', body: 'Hello' }
	await scope.services.db.insert(draftTable).values([
		{ ...draft, id: OPEN },
		{ ...draft, id: SENT, status: 'sent', sentAt: new Date() },
	])
	if (userId !== null) {
		await signIn(scope, userId)
	}
	return { html: renderToStaticMarkup(await runInScope(scope, () => DraftPage({ params: { id } }))), done }
}

it('lets the owner change an open one, and only read a sent one', async () => {
	const open = await show(OPEN, ADA)
	expect(open.html).toContain('<h1>News</h1>')
	expect(open.html).toContain('<form')
	expect(open.html).toContain(`href="/api/draft/${OPEN}/export"`)
	const sent = await show(SENT, ADA)
	expect(sent.html).toContain('<p>Hello</p>')
	expect(sent.html).not.toContain('<form')
})

it.each([
	['somebody else', OPEN, GRACE],
	['a visitor who is not signed in', OPEN, null],
	['an address that is no ID', 'nope', ADA],
])('has no page for %s', async (_name, id, userId) => {
	expect(await show(id, userId)).toEqual({ html: '', done: ['notFound'] })
})
