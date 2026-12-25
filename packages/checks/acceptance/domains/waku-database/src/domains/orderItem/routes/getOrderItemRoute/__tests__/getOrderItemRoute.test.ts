import { expect, it } from 'vitest'

import { createTestApi } from '@/testing/createTestApi.ts'

import { orderItemTable } from '../../../models/orderItemTable.ts'

const ID = 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11'

const get = async (id: string) => {
	const { request, scope } = await createTestApi()
	await scope.services.db.insert(orderItemTable).values({ id: ID })
	const response = await request(`/api/orderItem/${id}`)
	return { status: response.status, body: await response.json() }
}

it('returns the one asked for', async () => {
	expect(await get(ID)).toEqual({ status: 200, body: { status: 'active', id: ID } })
})

it('answers 404 with a code when there is none', async () => {
	const answer = await get('0b9d3a52-6c1f-4e7b-8d24-5a3e9f1c7b60')
	expect(answer).toEqual({ status: 404, body: { code: 'ORDER_ITEM_NOT_FOUND' } })
})

it('rejects an id that is not a UUID', async () => {
	expect(await get('42')).toMatchObject({
		status: 422,
		body: { code: 'VALIDATION_FAILED', issues: [{ path: 'id' }] },
	})
})
