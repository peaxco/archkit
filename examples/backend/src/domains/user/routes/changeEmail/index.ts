import { Hono } from 'hono'
import { z } from 'zod'

import { validate } from '#src/lib/validation/validate.ts'
import type { AppEnv } from '#src/types/appEnv.ts'
import { changeEmail } from '../../actions/changeEmail.ts'

const params = z.object({ id: z.uuid() })
const body = z.object({ email: z.email() })

export const changeEmailRoute = new Hono<AppEnv>().put(
	'/:id/email',
	validate('param', params),
	validate('json', body),
	async c => {
		const input = { ...c.req.valid('param'), ...c.req.valid('json') }
		return c.json(await changeEmail(c.get('actor'), c.get('services'), input))
	},
)
