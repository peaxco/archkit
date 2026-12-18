import { commonError } from '@/lib/errors/commonError.ts'
import { notReachable } from '@/utils/notReachable.ts'
import type { Caller } from '@/types/caller.ts'
import type { Services } from '@/types/services.ts'

import { userError } from '../constants/userError.ts'
import { lockUser } from '../models/lockUser.ts'
import { saveUser } from '../models/saveUser.ts'
import { mayManageUser } from '../utils/mayManageUser.ts'
import type { User } from '../index.ts'

type Input = { readonly id: string; readonly email: string }

/** A new address has to be confirmed again. */
export async function changeEmail(caller: Caller, { db }: Services, { id, email }: Input): Promise<User> {
	if (!mayManageUser(caller, id)) {
		throw commonError('FORBIDDEN')
	}
	return db.transaction(async tx => {
		const user = await lockUser(tx, id)
		if (user === null) {
			throw userError('USER_NOT_FOUND')
		}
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
