import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'

import { runInScope } from '@/lib/request/index.ts'
import { createTestScope } from '@/testing/createTestScope.ts'

import { orderItemTable } from '../../../models/orderItemTable.ts'
import { OrderItemPage } from '../OrderItemPage.tsx'

const ACTIVE = 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11'
const ARCHIVED = '0b9d3a52-6c1f-4e7b-8d24-5a3e9f1c7b60'

const show = async (id: string) => {
	const { scope, done } = await createTestScope()
	await scope.services.db
		.insert(orderItemTable)
		.values([{ id: ACTIVE }, { id: ARCHIVED, status: 'archived', archivedAt: new Date() }])
	return { html: renderToStaticMarkup(await runInScope(scope, () => OrderItemPage({ params: { id } }))), done }
}

it('offers to archive an active one only', async () => {
	const active = await show(ACTIVE)
	expect(active.html).toContain('<p>Active</p>')
	expect(active.html).toContain('<button')
	const archived = await show(ARCHIVED)
	expect(archived.html).toContain('<p>Archived</p>')
	expect(archived.html).not.toContain('<button')
})

it.each(['c41d9a3e-7b2f-4e8a-b5c6-1a9e3d7f2b04', '42'])('has no page for %s', async id => {
	expect(await show(id)).toEqual({ html: '', done: ['notFound'] })
})
