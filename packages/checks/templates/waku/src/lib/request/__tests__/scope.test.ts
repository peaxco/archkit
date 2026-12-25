import { expect, it } from 'vitest'

import { createTestScope } from '@/testing/createTestScope.ts'

import { requestScope, runInScope } from '../scope.ts'

it('keeps two requests apart that run at the same time', async () => {
	const read = async (name: string) => {
		const { scope } = await createTestScope({ cookies: { name } })
		return runInScope(scope, async () => {
			await Promise.resolve()
			return requestScope().cookie('name')
		})
	}
	expect(await Promise.all([read('Ada'), read('Grace')])).toEqual(['Ada', 'Grace'])
})

it('fails without a request, as in a static page', () => {
	expect(() => requestScope()).toThrow('render: "dynamic"')
})
