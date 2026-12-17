import { createMiddleware } from 'hono/factory'
import { z } from 'zod'

import { identifyCaller } from '@/domains/session/actions/index.ts'
import { commonError } from '@/lib/errors/commonError.ts'
import type { AppEnv } from '@/types/appEnv.ts'

const bearer = z
	.string()
	.regex(/^Bearer \S+$/)
	.transform(header => header.slice('Bearer '.length))

/**
 * Finds who calls, once. In this example the token is a session's ID, which the database knows or not, so nothing the
 * request says becomes the caller unchecked. A real project verifies its identity provider's token here instead.
 */
export const requireCaller = createMiddleware<AppEnv>(async (c, next) => {
	const services = c.get('services')
	const token = bearer.safeParse(c.req.header('Authorization'))
	const caller = token.success ? await identifyCaller(services, token.data) : null
	if (caller === null) {
		throw commonError('UNAUTHENTICATED')
	}
	c.set('caller', caller)
	// By ID only: an email or a name in the logs is personal data.
	c.set('services', { ...services, log: services.log.child({ userId: caller.userId }) })
	await next()
})
