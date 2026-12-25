import type { Db } from '@/db/db.ts'
import type { Logger } from '@/lib/logger/index.ts'
import type { Upstream } from '@/lib/upstream/index.ts'

/** What actions need from outside. Inside a transaction, pass { ...services, db: tx }. */
export type Services = {
	readonly db: Db
	readonly log: Logger
	/** The service that knows our plans and their prices. */
	readonly billing: Upstream
}
