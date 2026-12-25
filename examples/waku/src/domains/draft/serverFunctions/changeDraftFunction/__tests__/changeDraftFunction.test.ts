import { expect, it } from 'vitest'

import { runInScope } from '@/lib/request/index.ts'
import { createTestScope } from '@/testing/createTestScope.ts'
import { signIn } from '@/testing/signIn.ts'

import { draftTable } from '../../../models/draftTable.ts'
import { changeDraftFunction } from '../index.ts'

const ADA = 'c41d9a3e-7b2f-4e8a-b5c6-1a9e3d7f2b04'
const CHANGE = { id: 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11', subject: 'News', body: 'Hello' }

const requestWithDraft = async () => {
	const { scope, done } = await createTestScope()
	await scope.services.db.insert(draftTable).values({ ...CHANGE, ownerId: ADA, subject: 'Old' })
	return { scope, done }
}

it('saves for the owner, and shows the page again', async () => {
	const { scope, done } = await requestWithDraft()
	await signIn(scope, ADA)
	const answer = await runInScope(scope, () => changeDraftFunction(CHANGE))
	expect(answer).toEqual({ status: 'done', data: { status: 'open', ownerId: ADA, ...CHANGE } })
	expect(done).toEqual(['refresh'])
})

it('refuses somebody who is not signed in', async () => {
	const { scope, done } = await requestWithDraft()
	const answer = await runInScope(scope, () => changeDraftFunction(CHANGE))
	expect(answer).toEqual({ status: 'failed', code: 'UNAUTHENTICATED' })
	expect(done).toEqual([])
})

it('does nothing with input that the form would not send', async () => {
	const { scope } = await requestWithDraft()
	await expect(runInScope(scope, () => changeDraftFunction({ ...CHANGE, subject: ' ' }))).rejects.toThrow('subject')
})
