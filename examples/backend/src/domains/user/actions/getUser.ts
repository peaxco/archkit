import type { Services } from '@/types/services.ts'

import { userError } from '../constants/userError.ts'
import { findUser } from '../models/findUser.ts'
import type { User } from '../index.ts'

export async function getUser({ db }: Services, id: string): Promise<User> {
	const user = await findUser(db, id)
	if (user === null) {
		throw userError('USER_NOT_FOUND')
	}
	return user
}
