import { isSecretName } from './isSecretName.ts'

const HIDDEN = '[Redacted]'
/** ?name=value, &name=value and #name=value */
const PARAMETER = /([?&#])([^=&#\s]+)=([^&#\s"']+)/g
/** postgres://user:password@host, up to the last @: a password may contain one too. Not the port in https://host:443/. */
const PASSWORD = /(:\/\/[^/\s:@]*:)(?!\d+(?:[/?#]|$))[^\s"']+@/g
/** Bearer abc123, as in a header, but not "Bearer authentication". A JWT shows itself by how it starts. */
const CREDENTIALS = /\b(Bearer|Basic) +(?=\S*\d|\S{20})[\w.~+/=-]+/gi
const JWT = /\beyJ[\w-]+\.[\w-]+\.[\w-]*/g

/** Takes secrets out of a text. A sign-in link carries its "code" there, which is no secret elsewhere. */
export function hideInText(text: string): string {
	return text
		.replaceAll(PASSWORD, `$1${HIDDEN}@`)
		.replaceAll(CREDENTIALS, `$1 ${HIDDEN}`)
		.replaceAll(JWT, HIDDEN)
		.replaceAll(PARAMETER, (all: string, start: string, name: string) =>
			name === 'code' || isSecretName(name) ? `${start}${name}=${HIDDEN}` : all,
		)
}
