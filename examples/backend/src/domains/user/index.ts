import type { z } from 'zod'

import type { userSchema } from './schemas/userSchema.ts'

export type User = z.infer<typeof userSchema>
