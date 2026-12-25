import { fc, test } from '@fast-check/vitest'
import { expect } from 'vitest'

import { planSchema } from '../planSchema.ts'

test.prop([fc.string(), fc.integer({ max: 0 })])('takes no paid plan that costs nothing', (name, priceInCents) => {
	expect(planSchema.safeParse({ kind: 'paid', name, priceInCents }).success).toBe(false)
	expect(planSchema.parse({ kind: 'free', name, priceInCents })).toEqual({ kind: 'free', name })
})
