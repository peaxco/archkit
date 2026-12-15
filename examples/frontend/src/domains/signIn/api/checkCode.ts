import { request } from '#src/lib/http/request.ts'

export async function checkCode(email: string, code: string, signal: AbortSignal): Promise<void> {
	await request({ method: 'POST', url: '/sign-in', data: { email, code }, signal })
}
