import { z } from 'zod'

import { AppError } from '@/lib/errors/index.ts'
import { requestScope } from '@/lib/request/index.ts'
import type { RequestScope } from '@/lib/request/index.ts'

import { getDraft } from '../../actions/getDraft.ts'
import { ChangeDraft } from '../../features/index.ts'
import type { Draft } from '../../index.ts'

/** The address is whatever a visitor typed. */
const idSchema = z.uuid()

type Props = { readonly params: { readonly id: string } }

export async function DraftPage({ params }: Props) {
	const scope = requestScope()
	const id = idSchema.safeParse(params.id)
	const draft = id.success ? await draftFor(scope, id.data) : null
	if (draft === null) {
		scope.notFound()
		return null
	}
	return (
		<main>
			<title>{draft.subject}</title>
			<h1>{draft.subject}</h1>
			{draft.status === 'open' ? (
				<ChangeDraft draft={{ id: draft.id, subject: draft.subject, body: draft.body }} />
			) : (
				<p>{draft.body}</p>
			)}
			<a href={`/api/draft/${draft.id}/export`}>Download</a>
		</main>
	)
}

/** A visitor who isn't signed in gets the page for unknown addresses too: this example leaves out how people sign in. */
async function draftFor({ caller, services }: RequestScope, id: string): Promise<Draft | null> {
	try {
		return await getDraft(await caller(), services, id)
	} catch (error) {
		if (error instanceof AppError && error.status < 500) {
			return null
		}
		throw error
	}
}
