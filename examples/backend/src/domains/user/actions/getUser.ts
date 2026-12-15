import { commonError } from '#src/lib/errors/commonError.ts'
import type { Actor } from '#src/types/actor.ts'
import type { Services } from '#src/types/services.ts'
import { userError } from '../constants/userError.ts'
import type { User } from '../index.ts'
import { findUser } from '../models/findUser.ts'
import { mayManageUser } from '../utils/mayManageUser.ts'

export async function getUser(actor: Actor, { db }: Services, id: string): Promise<User> {
	if (!mayManageUser(actor, id)) throw commonError('FORBIDDEN')
	const user = await findUser(db, id)
	if (user === null) throw userError('USER_NOT_FOUND')
	return user
}
