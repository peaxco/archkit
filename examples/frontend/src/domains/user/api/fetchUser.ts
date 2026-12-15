import { request } from '@/lib/http/request.ts'

import { userSchema } from '../schemas/userSchema.ts'
import type { User } from '../index.ts'

export async function fetchUser(id: string, signal: AbortSignal): Promise<User> {
	return userSchema.parse(await request({ url: `/user/${id}`, signal }))
}
