import { expect, it } from 'vitest'

import { lineIndex } from '../lines.ts'

it('gives the line of each offset, counted from 1', () => {
	const text = 'ab\n\ncd\ne'
	const lineAt = lineIndex(text)
	expect([...text].map((_, offset) => lineAt(offset))).toEqual([1, 1, 1, 2, 3, 3, 3, 4])
	expect(lineIndex('')(0)).toBe(1)
})
