import { ApiError } from '@/lib/http/ApiError.ts'

const MESSAGES: Readonly<Record<string, string>> = {
	UNABLE_TO_UPDATE_DISABLED_USER: 'This account is disabled, so its address can’t be changed.',
}

export function describeChangeEmailError(error: Error): string {
	if (!(error instanceof ApiError)) {
		return 'Something went wrong.'
	}
	if (error.failure.kind === 'unreachable') {
		return 'We could not reach the server. Try again.'
	}
	return MESSAGES[error.failure.code] ?? 'Something went wrong.'
}
