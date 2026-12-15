import { screen } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { expect, it } from 'vitest'

import { API_URL } from '@/testing/API_URL.ts'
import { renderWithQueries } from '@/testing/renderWithQueries.tsx'
import { server } from '@/testing/server.ts'

import { UserProfile } from '../UserProfile.tsx'

const ID = 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11'

const show = (response: () => Response) => {
	server.use(http.get(`${API_URL}/user/${ID}`, response))
	renderWithQueries(<UserProfile id={ID} />)
}

it('does not offer a new address to a disabled user', async () => {
	show(() => HttpResponse.json({ id: ID, email: 'ada@example.com', status: 'disabled', disabledReason: 'abuse' }))
	expect(screen.getByRole('status').textContent).toBe('Loading…')
	expect(await screen.findByRole('heading', { name: 'ada@example.com' })).toBeDefined()
	expect(screen.queryByRole('button')).toBeNull()
})

it.each([
	['an error', () => HttpResponse.json({ code: 'USER_NOT_FOUND' }, { status: 404 })],
	['data of an unexpected shape', () => HttpResponse.json({ id: ID, status: 'deleted' })],
])('says so after %s', async (_name, response) => {
	show(response)
	expect((await screen.findByRole('alert')).textContent).toBe('This could not be loaded.')
})
