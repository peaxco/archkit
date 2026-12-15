import { expect, it } from 'vitest'

import { webOriginSchema } from '../validation/webOriginSchema.ts'

it.each([
	['https://app.example.com/', 'https://app.example.com'],
	['http://localhost:5173/start', 'http://localhost:5173'],
])('reads %s as %s', (address, origin) => {
	expect(webOriginSchema.parse(address)).toBe(origin)
})

it.each(['localhost:5173', 'app.example.com:443', 'app.example.com', 'file:///app', '*', 'null'])(
	'refuses %s',
	address => {
		expect(webOriginSchema.safeParse(address).success).toBe(false)
	},
)
