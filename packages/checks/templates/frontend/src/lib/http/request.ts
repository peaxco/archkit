import type { AxiosRequestConfig } from 'axios'
import axios, { isAxiosError } from 'axios'

import { getEnv } from '#src/env.ts'
import { ApiError } from './ApiError.ts'
import { errorBodySchema } from './errorBodySchema.ts'

const client = axios.create({ baseURL: getEnv().VITE_API_URL, timeout: 15_000, withCredentials: true })

/** The only way to call the backend. The result is unknown on purpose: parse it with a Zod schema. */
export async function request(config: AxiosRequestConfig): Promise<unknown> {
	try {
		const { data } = await client.request<unknown>(config)
		return data
	} catch (error) {
		if (!isAxiosError(error)) throw error
		throw toApiError(error)
	}
}

function toApiError(error: {
	readonly response?: { readonly status: number; readonly data: unknown } | undefined
}): ApiError {
	if (error.response === undefined) return new ApiError({ kind: 'unreachable' }, error)
	const { status, data } = error.response
	const body = errorBodySchema.safeParse(data)
	return new ApiError({ kind: 'rejected', status, code: body.success ? body.data.code : 'UNKNOWN_ERROR' }, error)
}
