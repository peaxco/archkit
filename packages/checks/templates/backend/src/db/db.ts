import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'

/** A connection or a transaction: model functions take either as their first argument. */
export type Db = PgDatabase<PgQueryResultHKT, Record<string, never>>
