import { Hono } from 'hono'
import { expect, it, vi } from 'vitest'

import { startSession } from '@/domains/session/actions/index.ts'
import { requestScope } from '@/lib/request/index.ts'
import { createTestServices } from '@/testing/createTestServices.ts'

import { withRequestScope } from '../withRequestScope.ts'

const { close, redirect } = vi.hoisted(() => ({ close: vi.fn(), redirect: vi.fn() }))

// It works only inside a build of Waku.
vi.mock('waku/router/server', () => ({ requestNotFound: vi.fn(), requestRedirect: redirect, requestRefresh: vi.fn() }))

const waiting: Promise<unknown>[] = []
const worker = {
	waitUntil: (work: Promise<unknown>) => waiting.push(work),
	passThroughOnException: () => undefined,
	props: {},
}

const send = async (answer: () => Response | Promise<Response>, session = 'old', opened = createTestServices()) => {
	const services = await opened
	const app = new Hono().use(withRequestScope(async () => ({ services, close }))).get('/', answer)
	return app.request('/', { headers: { Cookie: `session=${session}` } }, {}, worker)
}

it('hands the request to the code, and its cookies to the answer', async () => {
	const response = await send(() => {
		const { cookie, setCookie, redirect: goTo } = requestScope()
		setCookie('session', `${cookie('session')}er`)
		goTo('/home')
		return new Response(cookie('session'), { status: 201 })
	})
	expect(response.status).toBe(201)
	expect(await response.text()).toBe('older')
	expect(response.headers.getSetCookie()).toEqual([expect.stringContaining('session=older;')])
	expect(redirect).toHaveBeenCalledWith('/home')
})

it('knows the caller by the session in the cookie', async () => {
	const services = await createTestServices()
	const userId = crypto.randomUUID()
	const session = await startSession(services, userId)
	const answer = async () => Response.json(await requestScope().caller())
	const response = await send(answer, session.id, Promise.resolve(services))
	expect(await response.json()).toEqual({ kind: 'user', userId })
})

it('closes the services only after the last part of the answer', async () => {
	const parts = new TransformStream<Uint8Array, Uint8Array>()
	const response = await send(() => new Response(parts.readable))
	const writer = parts.writable.getWriter()
	const text = response.text()
	await writer.write(new TextEncoder().encode('late'))
	expect(close).not.toHaveBeenCalled()
	await writer.close()
	expect(await text).toBe('late')
	await Promise.all(waiting)
	expect(close).toHaveBeenCalledOnce()
})

it('also closes them after an answer without a body', async () => {
	const response = await send(() => new Response(null, { status: 204 }))
	expect(response.status).toBe(204)
	expect(close).toHaveBeenCalledOnce()
})
