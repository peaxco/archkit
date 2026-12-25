import { identifyCaller } from '@/domains/session/actions/index.ts'
import { commonError } from '@/lib/errors/index.ts'
import type { Caller } from '@/types/caller.ts'
import type { Services } from '@/types/services.ts'

/**
 * In this example the cookie holds a session's ID, which the database knows or not, so nothing the browser says becomes the
 * caller unchecked. A real project asks its identity provider here instead.
 */
export async function requireCaller(services: Services, sessionId: string | undefined): Promise<Caller> {
	const caller = sessionId === undefined ? null : await identifyCaller(services, sessionId)
	if (caller === null) {
		throw commonError('UNAUTHENTICATED')
	}
	return caller
}
