import { startSession } from '@/domains/session/actions/index.ts'
import type { RequestScope } from '@/lib/request/index.ts'

/** From here on, the request comes from this user. */
export async function signIn({ services, setCookie }: RequestScope, userId: string): Promise<void> {
	const session = await startSession(services, userId)
	setCookie('session', session.id)
}
