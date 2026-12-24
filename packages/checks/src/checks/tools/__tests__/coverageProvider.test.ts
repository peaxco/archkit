import path from 'node:path'

import { expect, it } from 'vitest'
import { z } from 'zod'

import { isLower } from '../../../commands/isLower.ts'
import provider from '../coverageProvider.ts'
import { coverageReport } from '../coverageReport.ts'

const OWN = path.resolve(import.meta.dirname, '../../../commands/isLower.ts')
const ELSEWHERE = path.resolve(import.meta.dirname, '../../../../../../node_modules/zod/index.js')

const ranSchema = z.array(
	z.object({
		file: z.string(),
		before: z.number(),
		functions: z.array(z.object({ functionName: z.string(), ranges: z.array(z.object({ count: z.number() })) })),
	}),
)

/** What a worker hands over after a test file. vitest says where the code of each file starts. */
async function take() {
	const moduleExecutionInfo = new Map([OWN, ELSEWHERE].map(file => [file, { startOffset: 7 }]))
	return ranSchema.parse(await provider.takeCoverage?.({ moduleExecutionInfo, coverageFilesDirectory: '' }))
}

it("counts the runs of the project's own code since the last time, and leaves packages out", async () => {
	await provider.startCoverage?.({ isolate: true, autoAttachSubprocess: false, reportsDirectory: '' })
	isLower('1.0.0', '2.0.0')
	isLower('2.0.0', '1.0.0')
	const [first, ...others] = await take()
	expect(others).toEqual([])
	expect(first).toMatchObject({ file: OWN, before: 7 })
	const runs = first?.functions.find(({ functionName }) => functionName === 'isLower')?.ranges[0]?.count
	expect(runs).toBe(2)
	expect((await take()).flatMap(({ functions }) => functions.map(({ functionName }) => functionName))).not.toContain(
		'isLower',
	)
})

it('writes no report when vitest never started it, instead of an empty one', async () => {
	await expect(async () => coverageReport().generateCoverage({})).rejects.toThrow('did not start')
})
