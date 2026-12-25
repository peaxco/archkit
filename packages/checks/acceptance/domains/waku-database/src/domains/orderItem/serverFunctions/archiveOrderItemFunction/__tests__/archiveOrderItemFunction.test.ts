import { expect, it } from 'vitest'

import { runInScope } from '@/lib/request/index.ts'
import { createTestScope } from '@/testing/createTestScope.ts'

import { getOrderItem } from '../../../actions/getOrderItem.ts'
import { orderItemTable } from '../../../models/orderItemTable.ts'
import { archiveOrderItemFunction } from '../index.ts'

const ID = 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11'

it('archives it once, and shows the page again', async () => {
	const { scope, done } = await createTestScope()
	await scope.services.db.insert(orderItemTable).values({ id: ID })
	const archived = { status: 'archived', id: ID, archivedAt: expect.any(Date) }
	expect(await runInScope(scope, () => archiveOrderItemFunction(ID))).toEqual({ status: 'done', data: archived })
	expect(await getOrderItem(scope.services, ID)).toEqual(archived)
	expect(done).toEqual(['refresh'])
	const again = await runInScope(scope, () => archiveOrderItemFunction(ID))
	expect(again).toEqual({ status: 'failed', code: 'ORDER_ITEM_NOT_FOUND' })
})

it('touches no other one', async () => {
	const { scope } = await createTestScope()
	const other = '0b9d3a52-6c1f-4e7b-8d24-5a3e9f1c7b60'
	await scope.services.db.insert(orderItemTable).values([{ id: ID }, { id: other }])
	await runInScope(scope, () => archiveOrderItemFunction(ID))
	expect(await getOrderItem(scope.services, other)).toEqual({ status: 'active', id: other })
})

it('refuses what is not an id', async () => {
	const { scope } = await createTestScope()
	await expect(runInScope(scope, () => archiveOrderItemFunction('42'))).rejects.toThrow('UUID')
})
