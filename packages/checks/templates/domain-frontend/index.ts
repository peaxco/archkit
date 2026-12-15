import type { z } from 'zod'

import type { __domain__Schema } from './schemas/__domain__Schema.ts'

export type __Domain__ = z.infer<typeof __domain__Schema>
