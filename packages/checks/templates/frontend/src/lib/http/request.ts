import axios, { isAxiosError } from 'axios'
import type { AxiosRequestConfig } from 'axios'

import { env } from '@/env.ts'

import { toApiError } from './toApiError.ts'

const client = axios.create({ baseURL: env().VITE_API_URL, timeout: 15_000, withCredentials: true })

/** The only way to call the backend. The result is unknown on purpose: parse it with a Zod schema. */
export async function request(config: AxiosRequestConfig): Promise<unknown> {
	try {
		const { data } = await client.request<unknown>(config)
		return data
	} catch (error) {
		if (!isAxiosError(error)) {
			throw error
		}
		throw toApiError(error)
	}
}
