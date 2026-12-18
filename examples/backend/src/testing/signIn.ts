import { startSession } from '@/domains/session/actions/index.ts'
import type { Services } from '@/types/services.ts'

/** Headers of a request that the user sends, through a session of their own. */
export async function signIn(services: Services, userId: string): Promise<Record<string, string>> {
	const session = await startSession(services, userId)
	return { Authorization: `Bearer ${session.id}`, 'Content-Type': 'application/json' }
}
