import { Hono } from 'hono'
import { expect, it } from 'vitest'
import { z } from 'zod'

import { validate } from '../validation/validate.ts'

const app = new Hono().post('/', validate('form', z.object({ name: z.string().min(1) })), c =>
	c.json(c.req.valid('form')),
)

it.each([
	['Ada', 200, { name: 'Ada' }],
	['', 422, { code: 'VALIDATION_FAILED', issues: [{ path: 'name', code: 'too_small' }] }],
])('reads the form with the name "%s"', async (name, status, answer) => {
	const body = new FormData()
	body.set('name', name)
	const response = await app.request('/', { method: 'POST', body })
	expect(response.status).toBe(status)
	expect(await response.json()).toEqual(answer)
})
