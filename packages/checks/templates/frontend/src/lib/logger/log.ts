import { pino } from 'pino'

import { getEnv } from '#src/env.ts'

export const log = pino({ level: getEnv().VITE_LOG_LEVEL, browser: { asObject: true } })
