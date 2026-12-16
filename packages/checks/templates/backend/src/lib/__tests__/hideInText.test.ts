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
	['sent Basic dTpw', 'sent Basic [Redacted]'],
	['sent bearer ab+cd', 'sent bearer [Redacted]'],
	['sent Bearer ab.cd', 'sent Bearer [Redacted]'],
	['sent Bearer abcdefghijklmnopqrst', 'sent Bearer [Redacted]'],
	['Authorization: Bearer abcdef', 'Authorization: Bearer [Redacted]'],
	['{"authorization":"Basic abc"}', '{"authorization":"Basic [Redacted]"}'],
	['authorization=abc; next', 'authorization=[Redacted]; next'],
	['got eyJhbGciOi.eyJzdWIi.x-1_', 'got [Redacted]'],
	['sent BASIC dTpw and BEARER x1', 'sent BASIC [Redacted] and BEARER [Redacted]'],
	['Authorization: Digest username="ada", response="x1"', 'Authorization: Digest [Redacted]'],
	['Authorization: Digest username="ada"\nAccept: text/html', 'Authorization: Digest [Redacted]\nAccept: text/html'],
	[
		'{"authorization":"Digest username=\\"ada\\", response=\\"x1\\"","ok":1}',
		'{"authorization":"Digest [Redacted]","ok":1}',
	],
	['see (https://a.b/?token=x1) now', 'see (https://a.b/?token=[Redacted]) now'],
	['Authorization: Basic dTpw==, next', 'Authorization: Basic [Redacted], next'],
	['Authorization: ghp_x1 was rejected', 'Authorization: [Redacted] was rejected'],
	['{"authorization":"ghp_x1 extra"}', '{"authorization":"[Redacted]"}'],
	['authorization: token=x1, request 42', 'authorization: [Redacted], request 42'],
	['GET https://a.b/?token=x1)x2 done', 'GET https://a.b/?token=[Redacted] done'],
	['see (https://a.b/?token=x1).', 'see (https://a.b/?token=[Redacted]).'],
	[
		'Authorization: AWS4-HMAC-SHA256 Credential=AKIA1/20261216/s3, SignedHeaders=host, Signature=x1',
		'Authorization: [Redacted]',
	],
	['Authorization: HOBA result="kid.challenge.x1"', 'Authorization: [Redacted]'],
	['GET /cb?authorization=k1&next=2', 'GET /cb?authorization=[Redacted]&next=2'],
	['https://a.b/?%74oken=x1', 'https://a.b/?%74oken=[Redacted]'],
	['https://a.b/?%E0%A4%A=x1&token=x2', 'https://a.b/?%E0%A4%A=x1&token=[Redacted]'],
	[
		'https://app:x1@a.b/c?contact=ada@example.com#to=bo@example.com',
		'https://app:[Redacted]@a.b/c?contact=ada@example.com#to=bo@example.com',
	],
])('takes the secret out of %s', (text, shown) => {
	expect(hideInText(text)).toBe(shown)
})

it.each([
	'https://a.b:443/c?page=2&sort=name',
	'https://a.b:443/c?to=ada@example.com',
	'what? a=b & c',
	'mail ada@example.com at 10:30',
	'Bearer authentication failed',
	'it uses Basic auth.',
	'it uses BASIC auth.',
	'Bearer Token expired',
	'authorization failed: no key',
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
