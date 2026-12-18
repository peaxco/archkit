import { Hono } from 'hono'
import { z } from 'zod'

import { validate } from '@/lib/validation/validate.ts'
import type { AppEnv } from '@/types/appEnv.ts'

import { changeEmail } from '../../actions/changeEmail.ts'

const params = z.object({ id: z.uuid() })
const body = z.object({ email: z.email() })
const query = z.object({ next: z.string().optional() })

export const changeEmailRoute = new Hono<AppEnv>().put(
	'/:id/email',
	validate('param', params),
	validate('json', body),
	validate('query', query),
	async c => {
		const input = { ...c.req.valid('param'), ...c.req.valid('json') }
		const user = await changeEmail(c.get('caller'), c.get('services'), input)
		const { next } = c.req.valid('query')
		return next === undefined ? c.json(user) : c.redirect(next)
	},
)
