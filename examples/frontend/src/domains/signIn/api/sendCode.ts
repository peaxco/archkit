import { request } from '#src/lib/http/request.ts'

export async function sendCode(email: string, signal: AbortSignal): Promise<void> {
	await request({ method: 'POST', url: '/sign-in/code', data: { email }, signal })
}
