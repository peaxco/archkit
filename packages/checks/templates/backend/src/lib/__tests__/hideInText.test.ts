import { expect, it } from 'vitest'

import { describeError } from '../logger/describeError.ts'
import { hideInText } from '../logger/hideInText.ts'
import { hideSecrets } from '../logger/hideSecrets.ts'

it.each([
	['https://a.b/c?page=2&access_token=x1', 'https://a.b/c?page=2&access_token=[Redacted]'],
	['https://a.b/#id_token=x1&state=ok', 'https://a.b/#id_token=[Redacted]&state=ok'],
	['sent https://a.b/sign-in?code=x1 twice', 'sent https://a.b/sign-in?code=[Redacted] twice'],
	['amqp://app:x1@queue:5672/app', 'amqp://app:[Redacted]@queue:5672/app'],
	['amqp://app:x1@x2/x3@queue:5672/app', 'amqp://app:[Redacted]@queue:5672/app'],
	['https://a.b/c?X-Amz-Signature=x1', 'https://a.b/c?X-Amz-Signature=[Redacted]'],
	['sent Bearer x1 twice', 'sent Bearer [Redacted] twice'],
	['got eyJhbGciOi.eyJzdWIi.x-1_', 'got [Redacted]'],
])('takes the secret out of %s', (text, shown) => {
	expect(hideInText(text)).toBe(shown)
})

it.each([
	'https://a.b:443/c?page=2&sort=name',
	'https://a.b:443/c?to=ada@example.com',
	'what? a=b & c',
	'mail ada@example.com at 10:30',
	'Bearer authentication failed',
])('keeps %s', text => {
	expect(hideInText(text)).toBe(text)
})

it('also looks at the texts in fields and errors', () => {
	const address = 'https://a.b/?token=x1'
	const error = new Error(`GET ${address}`)
	expect(hideSecrets({ urls: [address] })).toEqual({ urls: ['https://a.b/?token=[Redacted]'] })
	expect(describeError(error).message).toBe('GET https://a.b/?token=[Redacted]')
})

it('finds a secret by its name, also in a list of headers', () => {
	const secrets = { secretAccessKey: 'x1', signingKey: 'x1', encryptionKey: 'x1', pwd: 'x1', pass: 'x1' }
	const headers = [
		['cookie', 'sid=x1'],
		['accept', 'text/html'],
	]
	expect(JSON.stringify(hideSecrets({ ...secrets, headers }))).not.toContain('x1')
	const plain = { cacheKey: 'a', compass: 'b', tokens: 3, headers: [['accept', 'text/html']] }
	expect(hideSecrets(plain)).toEqual(plain)
})
