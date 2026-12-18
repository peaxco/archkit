import { Hono } from 'hono'
import { z } from 'zod'

import { validate } from '@/lib/validation/validate.ts'
import type { AppEnv } from '@/types/appEnv.ts'

import { getUser } from '../../actions/getUser.ts'

const params = z.object({ id: z.uuid() })

export const getUserRoute = new Hono<AppEnv>().get('/:id', validate('param', params), async c => {
	const { id } = c.req.valid('param')
	return c.json(await getUser(c.get('caller'), c.get('services'), id))
})
