import { enqueueJob } from '#src/domains/job/actions/index.ts'
import { endSessions } from '#src/domains/session/actions/index.ts'
import { commonError } from '#src/lib/errors/commonError.ts'
import type { Actor } from '#src/types/actor.ts'
import type { Services } from '#src/types/services.ts'
import { userError } from '../constants/userError.ts'
import type { User } from '../index.ts'
import { lockUser } from '../models/lockUser.ts'
import { saveUser } from '../models/saveUser.ts'

type Disabled = Extract<User, { status: 'disabled' }>
type Input = { readonly id: string; readonly reason: Disabled['disabledReason'] }

/** One transaction: the user is never disabled while still signed in. The email is a job, so it can't be lost. */
export async function disableUser(actor: Actor, services: Services, { id, reason }: Input): Promise<Disabled> {
	if (actor.kind === 'user') throw commonError('FORBIDDEN')
	return services.db.transaction(async tx => {
		const user = await lockUser(tx, id)
		if (user === null) throw userError('USER_NOT_FOUND')
		if (user.status === 'disabled') throw userError('USER_ALREADY_DISABLED')
		const disabled: Disabled = { status: 'disabled', id, email: user.email, disabledReason: reason }
		const inTransaction = { ...services, db: tx }
		await saveUser(tx, disabled)
		await endSessions(actor, inTransaction, id)
		await enqueueJob(actor, inTransaction, { kind: 'sendUserDisabledEmail', userId: id })
		return disabled
	})
}
