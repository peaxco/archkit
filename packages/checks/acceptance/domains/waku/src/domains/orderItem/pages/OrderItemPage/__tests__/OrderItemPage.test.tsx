import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'

import { runInScope } from '@/lib/request/index.ts'
import { createTestScope } from '@/testing/createTestScope.ts'
import { fakeNetwork } from '@/testing/fakeNetwork.ts'

import { OrderItemPage } from '../OrderItemPage.tsx'

const ID = 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11'

const show = async (answer: Response, id = ID) => {
	const { answers } = fakeNetwork()
	answers.mockResolvedValue(answer)
	const { scope, done } = await createTestScope()
	return {
		html: renderToStaticMarkup(await runInScope(scope, () => OrderItemPage({ params: { id } }))),
		done,
		answers,
	}
}

it('shows what the service returned', async () => {
	const active = await show(Response.json({ status: 'active', id: ID }))
	expect(active.html).toContain('<p>Active</p>')
	expect(active.answers.mock.calls.map(([url]) => url)).toEqual([new URL(`http://orders.test/orderItem/${ID}`)])
	const archived = await show(Response.json({ status: 'archived', id: ID, archivedAt: '2026-01-02T00:00:00.000Z' }))
	expect(archived.html).toContain('<p>Archived</p>')
})

it('says so when the service fails', async () => {
	const { html, done } = await show(new Response(null, { status: 500 }))
	expect(html).toContain('<p role="alert">This could not be loaded.</p>')
	expect(done).toEqual([])
})

it('has no page when the service knows none, and asks it only for ids', async () => {
	expect(await show(new Response(null, { status: 404 }))).toMatchObject({ html: '', done: ['notFound'] })
	const { answers, ...shown } = await show(new Response(null, { status: 500 }), '42')
	expect(shown).toEqual({ html: '', done: ['notFound'] })
	expect(answers).not.toHaveBeenCalled()
})
