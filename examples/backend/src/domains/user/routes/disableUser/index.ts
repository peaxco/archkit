import { Hono } from 'hono'
import { z } from 'zod'

import { validate } from '#src/lib/validation/validate.ts'
import type { AppEnv } from '#src/types/appEnv.ts'
import { disableUser } from '../../actions/disableUser.ts'

const params = z.object({ id: z.uuid() })
const body = z.object({ reason: z.enum(['abuse', 'userRequest']) })

export const disableUserRoute = new Hono<AppEnv>().post(
	'/:id/disable',
	validate('param', params),
	validate('json', body),
	async c => {
		const input = { ...c.req.valid('param'), ...c.req.valid('json') }
		return c.json(await disableUser(c.get('actor'), c.get('services'), input))
	},
)
