import { commonError } from '#src/lib/errors/commonError.ts'
import type { Actor } from '#src/types/actor.ts'
import type { Services } from '#src/types/services.ts'
import { notReachable } from '#src/utils/notReachable.ts'
import { userError } from '../constants/userError.ts'
import type { User } from '../index.ts'
import { lockUser } from '../models/lockUser.ts'
import { saveUser } from '../models/saveUser.ts'
import { mayManageUser } from '../utils/mayManageUser.ts'

type Input = { readonly id: string; readonly email: string }

/** A new address has to be confirmed again. */
export async function changeEmail(actor: Actor, { db }: Services, { id, email }: Input): Promise<User> {
	if (!mayManageUser(actor, id)) throw commonError('FORBIDDEN')
	return db.transaction(async tx => {
		const user = await lockUser(tx, id)
		if (user === null) throw userError('USER_NOT_FOUND')
		switch (user.status) {
			case 'disabled':
				throw userError('UNABLE_TO_UPDATE_DISABLED_USER')
			case 'active':
			case 'pendingConfirmation': {
				const changed: User = { status: 'pendingConfirmation', id, email }
				await saveUser(tx, changed)
				return changed
			}
			default:
				return notReachable(user)
		}
	})
}
