import { eq } from 'drizzle-orm'

import type { Db } from '@/db/db.ts'

import { userSchema } from '../schemas/userSchema.ts'
import type { User } from '../index.ts'

import { userTable } from './userTable.ts'

export async function findUser(db: Db, id: string): Promise<User | null> {
	const [row] = await db.select().from(userTable).where(eq(userTable.id, id))
	return row === undefined ? null : userSchema.parse(row)
}
