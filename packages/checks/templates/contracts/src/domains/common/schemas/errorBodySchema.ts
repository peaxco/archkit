import { z } from 'zod'

/** The body of every failed response. */
export const errorBodySchema = z.object({ code: z.string() })
