import { z } from 'zod'

import type { Services } from '@/types/services.ts'

import { planSchema } from '../schemas/planSchema.ts'
import type { Plan } from '../index.ts'

/** Every visitor sees the same plans, so they may be kept. A new price shows up after five minutes. */
export function fetchPlans({ billing }: Services): Promise<readonly Plan[]> {
	return billing.read('plans', z.array(planSchema), { cacheSeconds: 300 })
}
