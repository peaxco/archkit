import type { z } from 'zod'

import { commonError } from '../errors/index.ts'

import { upstreamError } from './upstreamError.ts'

const TIMEOUT_MS = 5000
const CACHE = 'upstream'

/**
 * An answer is either the same for everybody, and may be kept for some seconds, or it is for one caller, whom the headers
 * name. Never both: the next visitor would get the answer of the one before.
 */
type ReadOptions =
	| { readonly cacheSeconds: number; readonly headers?: never }
	| { readonly cacheSeconds?: never; readonly headers?: Readonly<Record<string, string>> }

type SendOptions = {
	readonly method: 'POST' | 'PUT' | 'PATCH' | 'DELETE'
	readonly body: unknown
	readonly headers?: Readonly<Record<string, string>>
}

/**
 * One other service. Paths start without a slash: 'plans/basic'. A value in a path goes through encodeURIComponent first.
 * A missing thing becomes NOT_FOUND. The schema gets undefined for an answer without a body, such as that of a DELETE.
 */
export type Upstream = {
	readonly read: <Schema extends z.ZodType>(
		path: string,
		schema: Schema,
		options?: ReadOptions,
	) => Promise<z.output<Schema>>
	readonly send: <Schema extends z.ZodType>(
		path: string,
		schema: Schema,
		options: SendOptions,
	) => Promise<z.output<Schema>>
}

/** src/app/createServices.ts makes one for each service, and the domains' upstream/ folders call it. */
export function createUpstream(baseUrl: string): Upstream {
	const base = new URL(baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`)
	return {
		read: async (path, schema, { cacheSeconds, headers = {} } = {}) => {
			const url = addressBelow(base, path)
			return cacheSeconds === undefined
				? parseAnswer(schema, await load(url, { headers }))
				: readThroughCache(url, schema, cacheSeconds)
		},
		send: async (path, schema, { method, body, headers = {} }) =>
			parseAnswer(
				schema,
				await load(addressBelow(base, path), {
					method,
					body: JSON.stringify(body),
					headers: { ...headers, 'Content-Type': 'application/json' },
				}),
			),
	}
}

/**
 * A value in the path must not lead to another place, which would get the headers meant for this one: '../', a slash at the
 * start or a whole address. Each '..' that new URL follows makes the address shorter than the path that was asked for.
 */
function addressBelow(base: URL, path: string): URL {
	const url = new URL(path, base)
	const [asked = ''] = path.split(/[?#]/)
	const isBelow = url.href.startsWith(base.href)
	if (!isBelow || partsOf(url.pathname.slice(base.pathname.length)) !== partsOf(asked)) {
		throw new Error('The path for another service leads out of its address. Use encodeURIComponent for each value.')
	}
	return url
}

function partsOf(path: string): number {
	return path.split(/[/\\]/).length
}

async function readThroughCache<Schema extends z.ZodType>(
	url: URL,
	schema: Schema,
	cacheSeconds: number,
): Promise<z.output<Schema>> {
	const cache = await caches.open(CACHE)
	const kept = await cache.match(url)
	const known = kept && schema.safeParse(await bodyOf(kept))
	// One from before a release may not fit the schema any more. Then the service is asked again.
	if (known?.success) {
		return known.data
	}
	const answer = await load(url, {})
	const copy = new Response(answer.clone().body, { headers: { 'Cache-Control': `max-age=${cacheSeconds}` } })
	const data = await parseAnswer(schema, answer)
	await cache.put(url, copy)
	return data
}

async function load(url: URL, init: RequestInit): Promise<Response> {
	const answer = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) }).catch((cause: unknown) => {
		throw upstreamError('UPSTREAM_UNAVAILABLE', cause)
	})
	if (answer.status === 404) {
		throw commonError('NOT_FOUND')
	}
	if (!answer.ok) {
		throw upstreamError('UPSTREAM_FAILED', new Error(`${url.pathname} answered ${answer.status}`))
	}
	return answer
}

/** The other service may change without us, so what it sends is checked like any other input. */
async function parseAnswer<Schema extends z.ZodType>(schema: Schema, answer: Response): Promise<z.output<Schema>> {
	try {
		return schema.parse(await bodyOf(answer))
	} catch (error) {
		throw upstreamError('UPSTREAM_FAILED', error)
	}
}

async function bodyOf(answer: Response): Promise<unknown> {
	const text = await answer.text()
	return text === '' ? undefined : JSON.parse(text)
}
