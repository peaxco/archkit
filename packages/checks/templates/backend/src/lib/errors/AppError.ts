export type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 422 | 429 | 500 | 502 | 503

/** A failure the caller should know about. Anything else becomes INTERNAL_ERROR. */
export class AppError extends Error {
	readonly code: string
	readonly status: ErrorStatus

	constructor(code: string, status: ErrorStatus, cause?: unknown) {
		super(code, cause === undefined ? {} : { cause })
		this.name = 'AppError'
		this.code = code
		this.status = status
	}
}
