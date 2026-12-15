import type { Db } from '@/db/db.ts'
import type { Logger } from '@/lib/logger/createLogger.ts'

/** What actions need from outside. Inside a transaction, pass { ...services, db: tx }. */
export type Services = { readonly db: Db; readonly log: Logger }
