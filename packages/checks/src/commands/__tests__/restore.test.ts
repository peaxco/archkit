import { expect, it } from 'vitest'

import { restore } from '../restore.ts'

it("adds archkit's missing list items in archkit's order, with the project's own after them", () => {
	expect(restore(['a', 'b', 'c'], ['b', 'mine'])).toEqual(['a', 'b', 'c', 'mine'])
	expect(restore(['a', 'b'], ['mine', 'b', 'a'])).toEqual(['mine', 'b', 'a'])
	expect(restore({ x: 1, y: { z: true } }, { y: { z: false, own: 1 }, own: 2 })).toEqual({
		y: { z: true, own: 1 },
		own: 2,
		x: 1,
	})
})

it("updates a zone in place, and keeps the project's own zones and their order", () => {
	const domains = (publicFiles: string[]) => ({ name: 'domains', publicFiles })
	const shared = { name: 'shared', patterns: ['src/*/**'] }
	const app = { name: 'app', patterns: ['src/app/**', 'src/worker.ts'] }
	const expected = [domains(['index.ts', 'schemas/index.ts']), { name: 'app', patterns: ['src/app/**'] }, shared]
	expect(restore(expected, [domains(['index.ts']), app, { name: 'mine' }, shared])).toEqual([
		domains(['index.ts', 'schemas/index.ts']),
		app,
		{ name: 'mine' },
		shared,
	])
	expect(restore(expected, [app, { name: 'mine' }])).toEqual([expected[0], app, shared, { name: 'mine' }])
})
