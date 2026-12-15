import { screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { expect, it } from 'vitest'

import { API_URL } from '@/testing/API_URL.ts'
import { renderWithQueries } from '@/testing/renderWithQueries.tsx'
import { server } from '@/testing/server.ts'

import { SignIn } from '../SignIn.tsx'

const fill = async (label: RegExp, value: string, button: string) => {
	await userEvent.type(await screen.findByLabelText(label), value)
	await userEvent.click(screen.getByRole('button', { name: button }))
}

it('signs in after a wrong code', async () => {
	server.use(
		http.post(`${API_URL}/sign-in/code`, () => new HttpResponse(null, { status: 204 })),
		http.post(`${API_URL}/sign-in`, () => HttpResponse.json({ code: 'WRONG_CODE' }, { status: 422 }), {
			once: true,
		}),
		http.post(`${API_URL}/sign-in`, () => new HttpResponse(null, { status: 204 })),
	)
	renderWithQueries(<SignIn />)
	await fill(/Your email/, 'ada@example.com', 'Send code')
	await fill(/Code sent to ada@example.com/, '1', 'Sign in')
	expect((await screen.findByRole('alert')).textContent).toBe('That code is not right.')
	await fill(/Code sent to/, '2', 'Sign in')
	expect((await screen.findByRole('status')).textContent).toBe('Signed in as ada@example.com')
})

it('stays on the first step when the code cannot be sent', async () => {
	server.use(http.post(`${API_URL}/sign-in/code`, () => HttpResponse.error()))
	renderWithQueries(<SignIn />)
	await fill(/Your email/, 'ada@example.com', 'Send code')
	expect((await screen.findByRole('alert')).textContent).toBe('We could not send a code. Try again.')
})

it.each([
	['the backend is unreachable', () => HttpResponse.error()],
	['the backend is broken', () => HttpResponse.json({ code: 'INTERNAL_ERROR' }, { status: 500 })],
])('does not blame the code when %s', async (_name, answer) => {
	server.use(
		http.post(`${API_URL}/sign-in/code`, () => new HttpResponse(null, { status: 204 })),
		http.post(`${API_URL}/sign-in`, answer),
	)
	renderWithQueries(<SignIn />)
	await fill(/Your email/, 'ada@example.com', 'Send code')
	await fill(/Code sent to/, '1', 'Sign in')
	expect((await screen.findByRole('alert')).textContent).toBe('We could not check the code. Try again.')
})

it('goes back to correct a mistyped address', async () => {
	server.use(
		http.post(`${API_URL}/sign-in/code`, () => new HttpResponse(null, { status: 204 })),
		http.post(`${API_URL}/sign-in`, () => new HttpResponse(null, { status: 204 })),
	)
	renderWithQueries(<SignIn />)
	await fill(/Your email/, 'ada@exmaple.com', 'Send code')
	await userEvent.click(await screen.findByRole('button', { name: 'Use another address' }))
	await fill(/Your email/, 'ada@example.com', 'Send code')
	await fill(/Code sent to/, '1', 'Sign in')
	expect((await screen.findByRole('status')).textContent).toBe('Signed in as ada@example.com')
})
