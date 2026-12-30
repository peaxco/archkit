import { expect, it } from 'vitest'

import { BACKEND, FRONTEND, summary } from '../../../testing/createProject.ts'
import { createTypedProject } from '../../../testing/createTypedProject.ts'
import { layers } from '../layers.ts'

const check = (config: object, file: string, code: string) =>
	summary(layers(createTypedProject(config, { [file]: code })))

it.each([
	`fetch('/a')`,
	`window.fetch('/a')`,
	`globalThis['fetch']('/a')`,
	`new XMLHttpRequest()`,
	`new EventSource('/a')`,
	`new window.WebSocket('/a')`,
	`navigator.sendBeacon('/a')`,
])('keeps %s in src/lib/http of a frontend', call => {
	const code = `export const load = () => ${call}`
	expect(check(FRONTEND, 'src/domains/user/api/load.ts', code)).toEqual([
		'layers/request-outside-http src/domains/user/api/load.ts:1',
	])
	expect(check(FRONTEND, 'src/lib/http/load.ts', code)).toEqual(['passed'])
})

it.each([`fetch('/a')`, `globalThis.fetch('/a')`, `new WebSocket('/a')`, `new EventSource('/a')`])(
	'keeps %s in src/lib of a backend',
	call => {
		const code = `export const load = () => ${call}`
		const reported = (file: string) => [`layers/request-outside-lib ${file}:1`]
		for (const file of ['src/domains/user/actions/load.ts', 'src/app/load.ts']) {
			expect(check(BACKEND, file, code)).toEqual(reported(file))
		}
		expect(check(BACKEND, 'src/lib/pay/load.ts', code)).toEqual(['passed'])
		expect(check(BACKEND, 'src/testing/load.ts', code)).toEqual(['passed'])
	},
)

it("accepts an app's own fetch, which answers requests", () => {
	const code = `declare const app: { fetch(request: Request): Promise<Response> }
		export default { fetch: (request: Request) => app.fetch(request) }
		start({ fetch: async () => response })`
	expect(check(BACKEND, 'src/server.ts', code)).toEqual(['passed'])
})

it.each([
	`const call = fetch`,
	`pass(fetch)`,
	`start({ fetch })`,
	`let call; call = window.fetch`,
	`const load = (call = fetch) => call('/a')`,
	`const pick = () => fetch`,
	`const call = mine ?? fetch`,
	`const { fetch: load } = window`,
	`fetch.call(window, '/a')`,
	`const load = fetch.bind(window)`,
	`const { fetch } = globalThis; fetch('/a')`,
])('notices fetch under another name: %s', code => {
	expect(check(FRONTEND, 'src/domains/user/api/load.ts', code)).toEqual([
		'layers/request-outside-http src/domains/user/api/load.ts:1',
	])
})

it.each([
	`cache.fetch('/a')`,
	`({ fetch: 1 })`,
	`socket.send(text)`,
	`socket.readyState === WebSocket.OPEN`,
	`socket.readyState === window.WebSocket.CLOSED`,
	`socket instanceof WebSocket`,
])('accepts %s, which opens no connection', code => {
	expect(check(FRONTEND, 'src/domains/user/api/load.ts', `export const load = () => ${code}`)).toEqual(['passed'])
})
