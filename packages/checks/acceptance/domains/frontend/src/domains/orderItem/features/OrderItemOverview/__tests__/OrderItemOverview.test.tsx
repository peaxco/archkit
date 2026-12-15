import { screen } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { expect, it } from 'vitest'

import { API_URL } from '@/testing/API_URL.ts'
import { renderWithQueries } from '@/testing/renderWithQueries.tsx'
import { server } from '@/testing/server.ts'

import { OrderItemOverview } from '../OrderItemOverview.tsx'

const ID = 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11'

const show = (response: () => Response) => {
	server.use(http.get(`${API_URL}/orderItem/${ID}`, response))
	renderWithQueries(<OrderItemOverview id={ID} />)
}

it('shows what the backend returned', async () => {
	show(() => HttpResponse.json({ status: 'archived', id: ID, archivedAt: '2026-01-02T00:00:00.000Z' }))
	expect(screen.getByRole('status').textContent).toBe('Loading…')
	expect((await screen.findByText(/^Archived/)).textContent).toBe('Archived on 2026-01-02')
})

it('says so when the backend answers with an error', async () => {
	show(() => HttpResponse.json({ code: 'NOT_FOUND' }, { status: 404 }))
	expect((await screen.findByRole('alert')).textContent).toBe('This could not be loaded.')
})

it('does not show data of an unexpected shape', async () => {
	show(() => HttpResponse.json({ status: 'deleted', id: ID }))
	expect((await screen.findByRole('alert')).textContent).toBe('This could not be loaded.')
})
