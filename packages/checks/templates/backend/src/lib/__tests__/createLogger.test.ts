import { expectTypeOf, it } from 'vitest'

import type { Logger } from '../logger/createLogger.ts'

it('takes an error only as a field, and with a text', () => {
	type Arguments = Parameters<Logger['error']>
	expectTypeOf<[{ err: Error }, string]>().toExtend<Arguments>()
	expectTypeOf<[{ err: Error }]>().not.toExtend<Arguments>()
	expectTypeOf<[Error, string]>().not.toExtend<Arguments>()
})
