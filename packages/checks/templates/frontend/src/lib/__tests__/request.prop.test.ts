import { fc, test } from '@fast-check/vitest'
import { HttpResponse, http } from 'msw'
import { expect } from 'vitest'

import { API_URL, server } from '#src/testing/server.ts'
import { request } from '../http/request.ts'

const status = fc.integer({ min: 400, max: 599 })

test.prop([status, fc.string()])('keeps every status and code the backend sent', async (status, code) => {
	server.use(http.get(`${API_URL}/thing`, () => HttpResponse.json({ code }, { status })))
	await expect(request({ url: '/thing' })).rejects.toMatchObject({ failure: { kind: 'rejected', status, code } })
})
