import { fc, test } from '@fast-check/vitest'
import { Hono } from 'hono'
import { expect } from 'vitest'
import { z } from 'zod'

import { validate } from '../validation/validate.ts'

const app = new Hono().post('/', validate('json', z.object({ age: z.int().min(0) })), c => c.json(c.req.valid('json')))
const post = (body: unknown) =>
	app.request('/', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(body),
	})

test.prop([fc.nat(), fc.string()])('passes on only the fields the schema knows', async (age, secret) => {
	const response = await post({ age, secret })
	expect(await response.json()).toEqual({ age })
})

test.prop([fc.oneof(fc.string(), fc.integer({ max: -1 }))])('names the wrong field', async age => {
	const response = await post({ age })
	expect(response.status).toBe(422)
	expect(await response.json()).toMatchObject({ code: 'VALIDATION_FAILED', issues: [{ path: 'age' }] })
})
