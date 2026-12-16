import { isSecretName } from './isSecretName.ts'

const HIDDEN = '[Redacted]'
/** ?name=value, &name=value and #name=value */
const PARAMETER = /([?&#])([^=&#\s]+)=([^&#\s"']+)/g
/**
 * scheme://user:password@host, up to the last @ before the query or fragment: a password may contain one too, but an
 * address in the query is no password. Not the port in https://host:443/.
 */
const PASSWORD = /(:\/\/[^/\s:@?#]*:)(?!\d+(?:[/?#]|$))[^\s"'?#]+@/g
/** Authorization: Bearer abc, as a header in a text: whatever follows is the secret, however short. */
const AUTHORIZATION = /\b(authorization["']?\s*[:=]\s*["']?)(?:(Bearer|Basic|Digest|Token) +)?[^\s"',;]+/gi
/**
 * Bearer x1 or Basic dTpw on its own, but not "Bearer authentication" or "Basic auth.": a credential has a digit, a
 * sign, a capital letter after its first one, or twenty characters. A JWT shows itself by how it starts.
 */
const CREDENTIALS = /\b([Bb]earer|[Bb]asic) +(?=\S*\d|\S*[~+/=_-]|\S*\.\S|\S+[A-Z]|\S{20})[\w.~+/=-]+/g
const JWT = /\beyJ[\w-]+\.[\w-]+\.[\w-]*/g

/** Takes secrets out of a text. A sign-in link carries its "code" there, which is no secret elsewhere. */
export function hideInText(text: string): string {
	return text
		.replaceAll(PASSWORD, `$1${HIDDEN}@`)
		.replaceAll(AUTHORIZATION, (_all: string, start: string, scheme: string | undefined) =>
			scheme === undefined ? `${start}${HIDDEN}` : `${start}${scheme} ${HIDDEN}`,
		)
		.replaceAll(CREDENTIALS, `$1 ${HIDDEN}`)
		.replaceAll(JWT, HIDDEN)
		.replaceAll(PARAMETER, (all: string, start: string, name: string) =>
			isSecretParameter(nameOf(name)) ? `${start}${name}=${HIDDEN}` : all,
		)
}

function isSecretParameter(name: string): boolean {
	return name === 'code' || isSecretName(name)
}

/** %74oken is token: a name is judged as the server reads it. A broken escape is judged as written. */
function nameOf(name: string): string {
	try {
		return decodeURIComponent(name)
	} catch {
		return name
	}
}
