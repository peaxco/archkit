import { z } from 'zod'

export const errorBodySchema = z.object({ code: z.string() })
