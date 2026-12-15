import { z } from 'zod'

export const emailFormSchema = z.object({ email: z.email('Enter an email address') })
