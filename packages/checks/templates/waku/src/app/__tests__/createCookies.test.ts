import { expect, it } from 'vitest'

import { createCookies } from '../createCookies.ts'

it('reads what the browser sent, and what has changed since', () => {
	const cookies = createCookies('session=old; theme=dark')
	cookies.set('session', 'new one')
	cookies.set('theme', '', { maxAge: 0 })
	expect([cookies.get('session'), cookies.get('theme'), cookies.get('other')]).toEqual([
		'new one',
		undefined,
		undefined,
	])
})

it('hides a cookie from scripts and other sites, unless told otherwise', () => {
	const cookies = createCookies('')
	cookies.set('session', 'new one')
	cookies.set('cart', '1', { sameSite: 'Strict', maxAge: 60 })
	expect(cookies.finish()).toEqual([
		'session=new%20one; Path=/; HttpOnly; Secure; SameSite=Lax',
		'cart=1; Max-Age=60; Path=/; HttpOnly; Secure; SameSite=Strict',
	])
})

it('says so when the answer has gone already', () => {
	const cookies = createCookies('')
	cookies.finish()
	expect(() => cookies.set('session', 'new')).toThrow('session')
})
