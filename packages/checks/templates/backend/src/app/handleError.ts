import { HTTPException } from 'hono/http-exception'
import type { ErrorHandler } from 'hono'

import { AppError } from '@/lib/errors/AppError.ts'
import { commonError } from '@/lib/errors/commonError.ts'
import type { Logger } from '@/lib/logger/createLogger.ts'
import type { AppEnv } from '@/types/appEnv.ts'

/** The only place that turns an error into a response. */
export const handleError: ErrorHandler<AppEnv> = (error, c) => {
	const { log } = c.get('services')
	if (error instanceof AppError) {
		logFailure(log, error)
		return c.json({ code: error.code }, error.status)
	}
	// Hono throws these itself, for example when a body is not JSON.
	if (error instanceof HTTPException && error.status < 500) {
		const { code } = commonError('MALFORMED_REQUEST')
		log.warn({ code }, 'request failed')
		return c.json({ code }, error.status)
	}
	const { code, status } = commonError('INTERNAL_ERROR')
	log.error({ code, err: error }, 'unexpected error')
	return c.json({ code }, status)
}

/** A refusal says enough with its code. One with a cause, or of our own making, has to be looked into. */
function logFailure(log: Logger, error: AppError): void {
	const { code, status, cause } = error
	if (status >= 500) {
		log.error({ code, err: error }, 'request failed')
	} else if (cause === undefined) {
		log.warn({ code }, 'request failed')
	} else {
		log.warn({ code, err: error }, 'request failed')
	}
}
