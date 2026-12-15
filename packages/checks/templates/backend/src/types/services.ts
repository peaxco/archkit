import type { Logger } from '@/lib/logger/createLogger.ts'

/** What actions need from outside. A new client goes here, and src/app/createServices.ts makes it. */
export type Services = { readonly log: Logger }
