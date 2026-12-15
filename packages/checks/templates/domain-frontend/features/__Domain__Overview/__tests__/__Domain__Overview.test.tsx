import { screen } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { expect, it } from 'vitest'

import { renderWithQueries } from '#src/testing/renderWithQueries.tsx'
import { API_URL, server } from '#src/testing/server.ts'
import { __Domain__Overview } from '../__Domain__Overview.tsx'

const ID = 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11'

const show = (response: () => Response) => {
	server.use(http.get(`${API_URL}/__domain__/${ID}`, response))
	renderWithQueries(<__Domain__Overview id={ID} />)
}

it('shows what the backend returned', async () => {
	show(() => HttpResponse.json({ status: 'archived', id: ID, archivedAt: '2026-01-02T00:00:00.000Z' }))
	expect(screen.getByRole('status').textContent).toBe('Loading…')
	expect((await screen.findByText(/^Archived/)).textContent).toBe('Archived on 2026-01-02')
})

it('says so when the backend refuses', async () => {
	show(() => HttpResponse.json({ code: 'FORBIDDEN' }, { status: 403 }))
	expect((await screen.findByRole('alert')).textContent).toBe('This could not be loaded.')
})

it('does not show data of an unexpected shape', async () => {
	show(() => HttpResponse.json({ status: 'deleted', id: ID }))
	expect((await screen.findByRole('alert')).textContent).toBe('This could not be loaded.')
})
