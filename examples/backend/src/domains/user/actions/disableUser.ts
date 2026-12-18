import { enqueueJob } from '@/domains/job/actions/index.ts'
import { endSessions } from '@/domains/session/actions/index.ts'
import { commonError } from '@/lib/errors/commonError.ts'
import type { Caller } from '@/types/caller.ts'
import type { Services } from '@/types/services.ts'

import { userError } from '../constants/userError.ts'
import { lockUser } from '../models/lockUser.ts'
import { saveUser } from '../models/saveUser.ts'
import { mayManageUser } from '../utils/mayManageUser.ts'
import type { User } from '../index.ts'

type Disabled = Extract<User, { status: 'disabled' }>
type Input = { readonly id: string; readonly reason: Disabled['disabledReason'] }

/** One transaction: the user is never disabled while still signed in. The email is a job, so it can't be lost. */
export async function disableUser(caller: Caller, services: Services, { id, reason }: Input): Promise<Disabled> {
	if (!mayManageUser(caller, id)) {
		throw commonError('FORBIDDEN')
	}
	return services.db.transaction(async tx => {
		const user = await lockUser(tx, id)
		if (user === null) {
			throw userError('USER_NOT_FOUND')
		}
		if (user.status === 'disabled') {
			throw userError('USER_ALREADY_DISABLED')
		}
		const disabled: Disabled = { status: 'disabled', id, email: user.email, disabledReason: reason }
		const inTransaction = { ...services, db: tx }
		await saveUser(tx, disabled)
		await endSessions(inTransaction, id)
		await enqueueJob(inTransaction, { kind: 'sendUserDisabledEmail', userId: id })
		return disabled
	})
}
