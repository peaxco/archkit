import { expect, it } from 'vitest'

import { createTestServices } from '@/testing/createTestServices.ts'

import { draftTable } from '../../models/draftTable.ts'
import { changeDraft } from '../changeDraft.ts'
import { getDraft } from '../getDraft.ts'

const ID = 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11'
const OTHER_ID = '0b9d3a52-6c1f-4e7b-8d24-5a3e9f1c7b60'
const ada = { kind: 'user', userId: 'c41d9a3e-7b2f-4e8a-b5c6-1a9e3d7f2b04' } as const
const grace = { kind: 'user', userId: '7d2e6f10-3b4a-4c5d-9e8f-6a7b8c9d0e1f' } as const
const CHANGE = { id: ID, subject: 'News', body: 'Hello' }

const servicesWith = async (state: Partial<typeof draftTable.$inferInsert> = {}) => {
	const services = await createTestServices()
	const draft = { ownerId: ada.userId, subject: 'Old', body: '' }
	await services.db.insert(draftTable).values([
		{ ...draft, id: ID, ...state },
		{ ...draft, id: OTHER_ID },
	])
	return services
}

it('changes this draft and no other', async () => {
	const services = await servicesWith()
	const changed = { status: 'open', ownerId: ada.userId, ...CHANGE }
	expect(await changeDraft(ada, services, CHANGE)).toEqual(changed)
	expect(await getDraft(ada, services, ID)).toEqual(changed)
	expect(await getDraft(ada, services, OTHER_ID)).toMatchObject({ subject: 'Old' })
})

it('neither shows nor changes the draft of somebody else', async () => {
	const services = await servicesWith()
	await expect(getDraft(grace, services, ID)).rejects.toMatchObject({ code: 'DRAFT_NOT_FOUND' })
	await expect(changeDraft(grace, services, CHANGE)).rejects.toMatchObject({ code: 'DRAFT_NOT_FOUND' })
	expect(await getDraft(ada, services, ID)).toMatchObject({ subject: 'Old' })
})

it('changes nothing in one that was sent', async () => {
	const services = await servicesWith({ status: 'sent', sentAt: new Date() })
	await expect(changeDraft(ada, services, CHANGE)).rejects.toMatchObject({ code: 'DRAFT_ALREADY_SENT' })
	expect(await getDraft(ada, services, ID)).toMatchObject({ status: 'sent', subject: 'Old' })
})

it('reports one that does not exist', async () => {
	const attempt = changeDraft(ada, await createTestServices(), CHANGE)
	await expect(attempt).rejects.toMatchObject({ code: 'DRAFT_NOT_FOUND' })
})
