import { Hono } from 'hono'
import { z } from 'zod'

import { requestScope } from '@/lib/request/index.ts'
import { validate } from '@/lib/validation/index.ts'
import type { AppEnv } from '@/types/appEnv.ts'

import { getDraft } from '../../actions/getDraft.ts'

const params = z.object({ id: z.uuid() })

/** A download has an address of its own, which a page or a server function can't have. */
export const exportDraftRoute = new Hono<AppEnv>().get('/:id/export', validate('param', params), async c => {
	const { id } = c.req.valid('param')
	const { subject, body } = await getDraft(await requestScope().caller(), c.get('services'), id)
	c.header('Content-Disposition', 'attachment; filename="draft.txt"')
	return c.text(`${subject}\n\n${body}\n`)
})
