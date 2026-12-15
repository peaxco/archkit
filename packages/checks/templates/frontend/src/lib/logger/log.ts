import { pino } from 'pino'

import { env } from '@/env.ts'

export const log = pino({ level: env().VITE_LOG_LEVEL, browser: { asObject: true } })
