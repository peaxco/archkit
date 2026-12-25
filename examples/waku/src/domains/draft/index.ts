import type { z } from 'zod'

import type { changeDraftSchema, draftSchema } from './schemas/draftSchema.ts'

export type Draft = z.infer<typeof draftSchema>
export type DraftChange = z.infer<typeof changeDraftSchema>
