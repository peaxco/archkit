import { AppError, commonError } from '../errors/index.ts'
import { requestScope } from '../request/index.ts'
import type { RequestScope } from '../request/index.ts'

export type Answer<Data> =
	{ readonly status: 'done'; readonly data: Data } | { readonly status: 'failed'; readonly code: string }

/**
 * What a server function returns. The browser learns nothing of an error that a server function throws, so a known one goes
 * back as its code. Any other is logged, and becomes INTERNAL_ERROR.
 */
export async function answer<Data>(work: (scope: RequestScope) => Promise<Data>): Promise<Answer<Data>> {
	const scope = requestScope()
	const { log } = scope.services
	try {
		return { status: 'done', data: await work(scope) }
	} catch (error) {
		const code = error instanceof AppError ? error.code : commonError('INTERNAL_ERROR').code
		if (error instanceof AppError && error.status < 500) {
			log.warn({ code, err: error }, 'server function refused')
		} else {
			log.error({ code, err: error }, 'server function failed')
		}
		return { status: 'failed', code }
	}
}
