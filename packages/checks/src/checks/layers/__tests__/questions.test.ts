import { expect, it, vi } from 'vitest'

import { FRONTEND, summary } from '../../../testing/createProject.ts'
import { createTypedProject } from '../../../testing/createTypedProject.ts'
import { layers } from '../layers.ts'

const counted = vi.hoisted((): number[] => [])

/** The real compiler, which also counts what it's asked. */
vi.mock('typescript/unstable/sync', async importOriginal => {
	const real = await importOriginal<typeof import('typescript/unstable/sync')>()
	return {
		...real,
		API: class extends real.API {
			constructor(options: object) {
				super({ ...options, collectTiming: true })
			}

			override close(): void {
				counted.push(this.getTimingInfo().totals.requestCount)
				super.close()
			}
		},
	}
})

/** Every row has types of its own: an object, a function and a union. */
const rows = (count: number) =>
	Array.from(
		{ length: count },
		(_, row) =>
			`export const a${row} = { row${row}: text, read: (b: 'x${row}' | 'y${row}') => ({ b, size: ${row} }) }\nexport const b${row} = a${row}.read('x${row}').b`,
	).join('\n')

/** Each question takes a trip to another process. One for each type made this check take 9 seconds for 40 components. */
it('asks the compiler as often about a long file as about a short one', () => {
	for (const count of [1, 100]) {
		expect(summary(layers(createTypedProject(FRONTEND, { 'src/utils/a.ts': rows(count) })))).toEqual(['passed'])
	}
	expect(counted).toHaveLength(2)
	expect(counted[0]).toBeGreaterThan(0)
	expect(counted[1]).toBe(counted[0])
})
