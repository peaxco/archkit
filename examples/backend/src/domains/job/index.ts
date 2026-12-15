import type { z } from 'zod'

import type { jobSchema } from './schemas/jobSchema.ts'

/** Work that must happen even if the process dies right after the commit. */
export type Job = z.infer<typeof jobSchema>
export type JobHandlers = { readonly [Kind in Job['kind']]: (job: Extract<Job, { kind: Kind }>) => Promise<void> }
