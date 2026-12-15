import type { Actor } from '#src/types/actor.ts'
import { notReachable } from '#src/utils/notReachable.ts'

/** People manage themselves. Admins and jobs manage everyone. */
export function mayManageUser(actor: Actor, userId: string): boolean {
	switch (actor.kind) {
		case 'user':
			return actor.userId === userId
		case 'admin':
		case 'system':
			return true
		default:
			return notReachable(actor)
	}
}
