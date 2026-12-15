import type { Actor } from '#src/types/actor.ts'
import { notReachable } from './notReachable.ts'

/** Short and free of personal data, so every log line can say who did it. */
export function describeActor(actor: Actor): string {
	switch (actor.kind) {
		case 'user':
		case 'admin':
			return `${actor.kind}:${actor.userId}`
		case 'system':
			return `system:${actor.job}`
		default:
			return notReachable(actor)
	}
}
