import { request } from '#src/lib/http/request.ts'
import type { User } from '../index.ts'
import { userSchema } from '../schemas/userSchema.ts'

export async function fetchUser(id: string, signal: AbortSignal): Promise<User> {
	return userSchema.parse(await request({ url: `/user/${id}`, signal }))
}
