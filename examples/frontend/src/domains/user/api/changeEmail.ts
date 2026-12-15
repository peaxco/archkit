import { request } from '#src/lib/http/request.ts'
import type { User } from '../index.ts'
import { userSchema } from '../schemas/userSchema.ts'

export async function changeEmail(id: string, email: string): Promise<User> {
	return userSchema.parse(await request({ method: 'PUT', url: `/user/${id}/email`, data: { email } }))
}
