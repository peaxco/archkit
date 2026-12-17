import type { Caller } from '@/types/caller.ts'

/** A user manages their own account, and nobody else's. */
export function mayManageUser(caller: Caller, userId: string): boolean {
	return caller.userId === userId
}
