import { AppError } from './AppError.ts'
import type { ErrorStatus } from './AppError.ts'

/**
 * Turns a map of code → HTTP status into a function that creates those errors.
 * A code without a status, or an unknown code, doesn't compile. Pass the error that you caught as the cause.
 */
export function defineErrors<const Statuses extends Readonly<Record<string, ErrorStatus>>>(statuses: Statuses) {
	return (code: keyof Statuses & string, cause?: unknown): AppError =>
		new AppError(code, statuses[code] ?? 500, cause)
}
