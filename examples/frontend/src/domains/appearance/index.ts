import type { z } from 'zod'

import type { themeSchema } from './schemas/themeSchema.ts'

export type Theme = z.infer<typeof themeSchema>
