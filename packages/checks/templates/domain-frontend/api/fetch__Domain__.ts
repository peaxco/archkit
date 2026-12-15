import { request } from '#src/lib/http/request.ts'
import type { __Domain__ } from '../index.ts'
import { __domain__Schema } from '../schemas/__domain__Schema.ts'

export async function fetch__Domain__(id: string, signal: AbortSignal): Promise<__Domain__> {
	return __domain__Schema.parse(await request({ url: `/__domain__/${id}`, signal }))
}
