import { Hono } from 'hono'
import { z } from 'zod'

import { validate } from '#src/lib/validation/validate.ts'
import type { AppEnv } from '#src/types/appEnv.ts'
import { get__Domain__ } from '../../actions/get__Domain__.ts'

const params = z.object({ id: z.uuid() })

export const get__Domain__Route = new Hono<AppEnv>().get('/:id', validate('param', params), async c => {
	const { id } = c.req.valid('param')
	return c.json(await get__Domain__(c.get('actor'), c.get('services'), id))
})
