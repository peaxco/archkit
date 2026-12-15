/**
 * How the name of a secret ends, in small letters and without - or _: also newPassword, access_token and Set-Cookie. Not
 * "tokens" alone, which is often a number, but accessTokens.
 */
const SECRET =
	/(?:authorization|cookies?|credentials?|jwts?|otp|passphrase|passw(?:or)?d(?:s|hash|digest|salt)?|pwd|secrets?|sessionid|signature|token|(?:access|api|auth|bearer|csrf|id|refresh|reset|session)tokens)$/
/** "key" alone says little: a cache key is no secret. */
const SECRET_KEY =
	/(?:access|api|encryption|hmac|license|master|private|secret|servicerole|session|shared|signing|webhook)keys?$/
/** Too short to look for at the end of other words, such as "compass" and "spin". */
const SECRET_WORDS = new Set(['pass', 'dbpass', 'smtppass', 'pin', 'sig'])

export function isSecretName(name: string): boolean {
	const plain = name.replaceAll(/[-_]/g, '').toLowerCase()
	return SECRET.test(plain) || SECRET_KEY.test(plain) || SECRET_WORDS.has(plain)
}
