import { isSecretName } from './isSecretName.ts'

const HIDDEN = '[Redacted]'
/**
 * ?name=value, &name=value and #name=value. The value keeps a ")" inside it, but not one that closes the text around
 * it, even before a full stop, nor a stack frame's :line:column), so the whole secret goes and only the secret.
 */
const PARAMETER = /([?&#])([^=&#\s]+)=([^&#\s"']+?)(?=:\d+:\d+\)|\)?(?:[&#\s"']|$)|\)[.,;:!?](?:[\s"']|$))/g
/**
 * scheme://user:password@host, up to the last @ before the query or fragment: a password may contain one too, but an
 * address in the query is no password. Not the port in https://host:443/.
 */
const PASSWORD = /(:\/\/[^/\s:@?#]*:)(?!\d+(?:[/?#]|$))[^\s"'?#]+@/g
/**
 * "authorization": "Digest username=\"a\", ...", as in JSON: the whole quoted value is the secret. Only a known scheme
 * stays in front of it: any other first word may be the credential itself.
 */
const QUOTED_AUTHORIZATION =
	/\b(authorization["']?\s*[:=]\s*(["']))(?:(Bearer|Basic|Digest|Token|Negotiate|NTLM) +)?(?:\\.|(?!\2)[^\\\r\n])+/gi
/**
 * Authorization: Bearer abc, as a header in a text: whatever follows is the secret, however short. A scheme with
 * parameters, as in Digest username="a", response="b" or AWS4-HMAC-SHA256 Credential=…, Signature=…, hides them to the
 * end of the line. Only Digest's name stays: another first word may be the credential.
 */
const AUTHORIZATION =
	/\b(authorization["']?\s*[:=]\s*)(?![\s"'])(?:(Digest) +[^\r\n]*|(Bearer|Basic|Token|Negotiate|NTLM) +[^\s"',;&#]+|[A-Za-z][\w-]* +(?=[\w-]+=(?!=))[^\r\n]*|[^\s"',;&#]+)/gi
/**
 * Bearer x1 or Basic dTpw on its own, but not "Bearer authentication" or "Basic auth.": a credential has a digit, a
 * sign, a capital letter after its first one, or twenty characters. A JWT shows itself by how it starts.
 */
const CREDENTIALS = /\b([Bb]earer|BEARER|[Bb]asic|BASIC) +(?=\S*\d|\S*[~+/=_-]|\S*\.\S|\S+[A-Z]|\S{20})[\w.~+/=-]+/g
const JWT = /\beyJ[\w-]+\.[\w-]+\.[\w-]*/g

/** Takes secrets out of a text. A sign-in link carries its "code" there, which is no secret elsewhere. */
export function hideInText(text: string): string {
	return text
		.replaceAll(PASSWORD, `$1${HIDDEN}@`)
		.replaceAll(QUOTED_AUTHORIZATION, (_all: string, start: string, _quote: string, scheme?: string) =>
			hiddenAuthorization(start, scheme),
		)
		.replaceAll(AUTHORIZATION, (_all: string, start: string, digest?: string, scheme?: string) =>
			hiddenAuthorization(start, digest ?? scheme),
		)
		.replaceAll(CREDENTIALS, `$1 ${HIDDEN}`)
		.replaceAll(JWT, HIDDEN)
		.replaceAll(PARAMETER, (all: string, start: string, name: string) =>
			isSecretParameter(nameOf(name)) ? `${start}${name}=${HIDDEN}` : all,
		)
}

/** The scheme says how to read the rest, and is no secret. */
function hiddenAuthorization(start: string, scheme: string | undefined): string {
	return scheme === undefined ? `${start}${HIDDEN}` : `${start}${scheme} ${HIDDEN}`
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
