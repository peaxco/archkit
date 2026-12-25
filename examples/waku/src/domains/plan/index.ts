import type { z } from 'zod'

import type { planSchema } from './schemas/planSchema.ts'

export type Plan = z.infer<typeof planSchema>
