import { commonError } from '@/lib/errors/commonError.ts'
import type { Caller } from '@/types/caller.ts'
import type { Services } from '@/types/services.ts'

import { userError } from '../constants/userError.ts'
import { findUser } from '../models/findUser.ts'
import { mayManageUser } from '../utils/mayManageUser.ts'
import type { User } from '../index.ts'

export async function getUser(caller: Caller, { db }: Services, id: string): Promise<User> {
	if (!mayManageUser(caller, id)) {
		throw commonError('FORBIDDEN')
	}
	const user = await findUser(db, id)
	if (user === null) {
		throw userError('USER_NOT_FOUND')
	}
	return user
}
