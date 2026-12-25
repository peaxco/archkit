// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, expect, it } from 'vitest'

import { runInScope } from '@/lib/request/index.ts'
import { createTestScope } from '@/testing/createTestScope.ts'
import { signIn } from '@/testing/signIn.ts'

import { draftTable } from '../../../models/draftTable.ts'
import { ChangeDraft } from '../ChangeDraft.tsx'

afterEach(cleanup)

const ADA = 'c41d9a3e-7b2f-4e8a-b5c6-1a9e3d7f2b04'
const DRAFT = { id: 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11', subject: 'Old', body: '' }

/** The form and the server function in one process, with a real database behind them. */
const save = async (subject: string, isSignedIn = true) => {
	const { scope } = await createTestScope()
	await scope.services.db.insert(draftTable).values({ ...DRAFT, ownerId: ADA })
	if (isSignedIn) {
		await signIn(scope, ADA)
	}
	await runInScope(scope, async () => {
		render(<ChangeDraft draft={DRAFT} />)
		await userEvent.clear(screen.getByLabelText('Subject'))
		await userEvent.type(screen.getByLabelText('Subject'), subject)
		await userEvent.type(screen.getByLabelText('Text'), 'Hello')
		await userEvent.click(screen.getByRole('button', { name: 'Save' }))
	})
	return { saved: () => scope.services.db.select().from(draftTable) }
}

it('saves what was typed', async () => {
	const { saved } = await save('News')
	expect((await screen.findByRole('status')).textContent).toBe('Saved.')
	expect(await saved()).toMatchObject([{ subject: 'News', body: 'Hello' }])
})

it('asks for a subject before it sends anything', async () => {
	const { saved } = await save(' ')
	expect((await screen.findByRole('alert')).textContent).toBe('Write a subject')
	expect(await saved()).toMatchObject([{ subject: 'Old' }])
})

it('says what to do when the visitor is not signed in any more', async () => {
	await save('News', false)
	expect((await screen.findByRole('alert')).textContent).toBe('Sign in again to save this.')
	expect(screen.queryByRole('status')).toBeNull()
})

it('says so when the call itself fails, also after it worked before', async () => {
	await save('News')
	await screen.findByRole('status')
	// Outside a request, the server function throws before it can answer.
	await userEvent.click(screen.getByRole('button', { name: 'Save' }))
	expect((await screen.findByRole('alert')).textContent).toBe('This could not be saved. Please try again.')
	expect(screen.queryByRole('status')).toBeNull()
})
