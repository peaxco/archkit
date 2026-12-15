import { HttpResponse, http } from 'msw'
import { expect, it } from 'vitest'

import { API_URL } from '@/testing/API_URL.ts'
import { server } from '@/testing/server.ts'

import { request } from '../http/request.ts'

const failureOf = (response: () => Response) => {
	server.use(http.get(`${API_URL}/thing`, response))
	return request({ url: '/thing' }).catch((error: unknown) => error)
}

it('uses UNKNOWN_ERROR when the error has no code', async () => {
	const error = await failureOf(() => new HttpResponse('<html>', { status: 502 }))
	expect(error).toMatchObject({ failure: { kind: 'rejected', status: 502, code: 'UNKNOWN_ERROR' } })
})

it('tells an unreachable backend apart from a refusal', async () => {
	const error = await failureOf(() => HttpResponse.error())
	expect(error).toMatchObject({ failure: { kind: 'unreachable' } })
})
