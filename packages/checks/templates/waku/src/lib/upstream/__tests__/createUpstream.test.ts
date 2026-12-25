import { expect, it } from 'vitest'
import { z } from 'zod'

import { fakeNetwork } from '@/testing/fakeNetwork.ts'

import { createUpstream } from '../createUpstream.ts'

const planSchema = z.object({ price: z.number() })
const upstream = createUpstream('https://billing.example.com/v1')

it('reads an answer for one caller, and keeps nothing of it', async () => {
	const { answers, kept } = fakeNetwork()
	answers.mockResolvedValue(Response.json({ price: 5 }))
	const headers = { Authorization: 'Bearer a' }
	expect(await upstream.read('plans/basic', planSchema, { headers })).toEqual({ price: 5 })
	expect(answers).toHaveBeenCalledWith(
		new URL('https://billing.example.com/v1/plans/basic'),
		expect.objectContaining({ headers }),
	)
	expect(kept.size).toBe(0)
})

it('asks once for what may be kept, and says for how long', async () => {
	const { answers, kept } = fakeNetwork()
	answers.mockImplementation(() => Promise.resolve(Response.json({ price: 5 })))
	const read = () => upstream.read('plans/basic', planSchema, { cacheSeconds: 60 })
	expect([await read(), await read()]).toEqual([{ price: 5 }, { price: 5 }])
	expect(answers).toHaveBeenCalledOnce()
	expect([...kept.values()].map(({ headers }) => headers.get('Cache-Control'))).toEqual(['max-age=60'])
})

it('keeps no answer that is wrong', async () => {
	const { answers, kept } = fakeNetwork()
	answers.mockResolvedValue(Response.json({ price: 'five' }))
	const read = upstream.read('plans/basic', planSchema, { cacheSeconds: 60 })
	await expect(read).rejects.toMatchObject({ code: 'UPSTREAM_FAILED' })
	expect(kept.size).toBe(0)
})

it('sends JSON', async () => {
	const { answers } = fakeNetwork()
	answers.mockResolvedValue(Response.json({ price: 6 }))
	const options = { method: 'PUT', body: { price: 6 } } as const
	expect(await upstream.send('plans/basic', planSchema, options)).toEqual({ price: 6 })
	expect(answers.mock.calls[0]?.[1]).toMatchObject({
		method: 'PUT',
		body: '{"price":6}',
		headers: { 'Content-Type': 'application/json' },
	})
})

it.each([
	['a missing thing', () => Promise.resolve(new Response(null, { status: 404 })), 'NOT_FOUND'],
	['a failure there', () => Promise.resolve(new Response(null, { status: 500 })), 'UPSTREAM_FAILED'],
	['no answer', () => Promise.reject(new TypeError('no connection')), 'UPSTREAM_UNAVAILABLE'],
])('turns %s into an error of ours', async (_name, answer, code) => {
	const { answers } = fakeNetwork()
	answers.mockImplementation(answer)
	await expect(upstream.read('plans/basic', planSchema)).rejects.toMatchObject({ code })
})
