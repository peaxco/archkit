import { screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { expect, it } from 'vitest'

import { API_URL } from '@/testing/API_URL.ts'
import { renderWithQueries } from '@/testing/renderWithQueries.tsx'
import { server } from '@/testing/server.ts'

import { UserProfile } from '../../UserProfile/index.ts'

const USER = { id: 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11', email: 'old@example.com', status: 'active' }

const submit = async (email: string, response: () => Response) => {
	server.use(
		http.get(`${API_URL}/user/${USER.id}`, () => HttpResponse.json(USER)),
		http.put(`${API_URL}/user/${USER.id}/email`, response),
	)
	renderWithQueries(<UserProfile id={USER.id} />)
	const field = await screen.findByLabelText('Email')
	await userEvent.clear(field)
	await userEvent.type(field, email)
	await userEvent.click(screen.getByRole('button', { name: 'Change' }))
}

it('shows the changed user', async () => {
	const changed = { ...USER, email: 'new@example.com', status: 'pendingConfirmation' }
	await submit('new@example.com', () => HttpResponse.json(changed))
	const heading = await screen.findByRole('heading', { name: 'new@example.com' })
	expect(heading.nextElementSibling?.textContent).toBe('Waiting for confirmation')
})

it('asks for a real address before calling the backend', async () => {
	await submit('nope', () => HttpResponse.error())
	expect((await screen.findByRole('alert')).textContent).toBe('Enter an email address')
})

it.each([
	[
		'the account is disabled',
		() => HttpResponse.json({ code: 'UNABLE_TO_UPDATE_DISABLED_USER' }, { status: 409 }),
		/disabled/,
	],
	['the code is unknown', () => HttpResponse.json({ code: 'NEW_CODE' }, { status: 400 }), /Something went wrong/],
	['nothing answers', () => HttpResponse.error(), /could not reach the server/],
])('explains it when %s', async (_name, response, text) => {
	await submit('new@example.com', response)
	expect((await screen.findByRole('alert')).textContent).toMatch(text)
})
