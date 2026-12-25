// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, expect, it } from 'vitest'

import { runInScope } from '@/lib/request/index.ts'
import { createTestScope } from '@/testing/createTestScope.ts'

import { getOrderItem } from '../../../actions/getOrderItem.ts'
import { orderItemTable } from '../../../models/orderItemTable.ts'
import { ArchiveOrderItem } from '../ArchiveOrderItem.tsx'

afterEach(cleanup)

const ID = 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11'

it('archives it, and says so when that fails', async () => {
	const { scope } = await createTestScope()
	await scope.services.db.insert(orderItemTable).values({ id: ID })
	await runInScope(scope, async () => {
		render(<ArchiveOrderItem id={ID} />)
		await userEvent.click(screen.getByRole('button', { name: 'Archive' }))
		await expect.poll(() => getOrderItem(scope.services, ID)).toMatchObject({ status: 'archived' })
		expect(screen.queryByRole('alert')).toBeNull()
		await userEvent.click(await screen.findByRole('button', { name: 'Archive' }))
		expect((await screen.findByRole('alert')).textContent).toBe('This could not be archived.')
	})
})
