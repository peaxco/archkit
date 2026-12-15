import type { Actor } from '#src/types/actor.ts'

export function mayManageSessions(actor: Actor, userId: string): boolean {
	return actor.kind !== 'user' || actor.userId === userId
}
