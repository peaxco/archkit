import { commonError } from '#src/lib/errors/commonError.ts'
import type { Actor } from '#src/types/actor.ts'
import type { Services } from '#src/types/services.ts'
import { __domain__Error } from '../constants/__domain__Error.ts'
import type { __Domain__ } from '../index.ts'
import { find__Domain__ } from '../models/find__Domain__.ts'

export async function get__Domain__(actor: Actor, { db }: Services, id: string): Promise<__Domain__> {
	if (actor.kind === 'user') throw commonError('FORBIDDEN')
	const found = await find__Domain__(db, id)
	if (found === null) throw __domain__Error('__DOMAIN___NOT_FOUND')
	return found
}
