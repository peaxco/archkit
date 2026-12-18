import { expect, it } from 'vitest'

import { parseJsonc } from '../parseJson.ts'

it('reads JSON with comments and commas before a closing bracket', () => {
	const text = '{\n\t// why\n\t"a": [1, 2, /* three */ ], /* b */\n\t"b": { "c": true, }, // last\n}'
	expect(parseJsonc(text)).toEqual({ a: [1, 2], b: { c: true } })
})

it('leaves strings alone, also those that look like a comment or a trailing comma', () => {
	const value = { glob: 'src/{a,}/[b, ]/*', url: 'https://x.dev', quote: '\\" // no' }
	expect(parseJsonc(JSON.stringify(value))).toEqual(value)
})

it.each(['{ "a": ', '{,,}', '/* open', ''])('gives null for %j', text => {
	expect(parseJsonc(text)).toBeNull()
})
