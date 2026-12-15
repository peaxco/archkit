import { Hono } from 'hono'
import { z } from 'zod'

import { validate } from '#src/lib/validation/validate.ts'
import type { AppEnv } from '#src/types/appEnv.ts'
import { getUser } from '../../actions/getUser.ts'

const params = z.object({ id: z.uuid() })

export const getUserRoute = new Hono<AppEnv>().get('/:id', validate('param', params), async c => {
	const { id } = c.req.valid('param')
	return c.json(await getUser(c.get('actor'), c.get('services'), id))
})
