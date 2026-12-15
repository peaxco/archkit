import { expect, it } from 'vitest'

import { hideSecrets } from '../logger/hideSecrets.ts'

it('hides a secret at any depth, also in lists', () => {
	expect(hideSecrets({ id: 1, token: 'a', input: { users: [{ name: 'Ada', password: 'b' }] } })).toEqual({
		id: 1,
		token: '[Redacted]',
		input: { users: [{ name: 'Ada', password: '[Redacted]' }] },
	})
})

it.each([
	'newPassword', 'password_hash', 'passwd', 'access_token', 'refreshTokens', 'clientSecret', 'Set-Cookie', 'X-Api-Key', 'Authorization', 'jwt', 'otp', 'sessionId',
])(
	'knows that %s is a secret',
	name => {
		expect(hideSecrets({ [name]: 'a' })).toEqual({ [name]: '[Redacted]' })
	},
)

it.each(['tokens', 'passwordChangedAt', 'secretary', 'commitHash', 'code'])('shows %s', name => {
	expect(hideSecrets({ [name]: 'a' })).toEqual({ [name]: 'a' })
})

it('leaves out the values of a failed query, whatever the field is called', () => {
	const error = Object.assign(new Error('Failed query: select $1 params: my-secret'), {
		query: 'select $1',
		params: ['my-secret'],
	})
	const shown = hideSecrets({ err: error, job: { reason: error } })
	expect(shown).toMatchObject({
		err: { message: 'Failed query: select $1' },
		job: { reason: { message: 'Failed query: select $1' } },
	})
	expect(JSON.stringify(shown)).not.toContain('my-secret')
})

it('looks at what JSON would print of a date or another object', () => {
	class Login {
		readonly name = 'Ada'
		readonly password = 'a'
	}
	const wrapped = { toJSON: () => new Login() }
	expect(hideSecrets({ at: new Date(0), login: new Login(), wrapped })).toEqual({
		at: '1970-01-01T00:00:00.000Z',
		login: { name: 'Ada', password: '[Redacted]' },
		wrapped: { name: 'Ada', password: '[Redacted]' },
	})
})

it('ends an object that contains itself', () => {
	const loop: Record<string, unknown> = {}
	loop['self'] = loop
	expect(JSON.stringify(hideSecrets(loop))).toContain('"self":"[Object]"')
})

it('prints a number that JSON does not know', () => {
	expect(JSON.stringify(hideSecrets({ total: 12n, rows: [{ id: 9_007_199_254_740_993n }] }))).toBe(
		'{"total":"12","rows":[{"id":"9007199254740993"}]}',
	)
})
