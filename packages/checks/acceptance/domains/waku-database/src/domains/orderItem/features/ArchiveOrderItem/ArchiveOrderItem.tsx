'use client'

import { startTransition, useActionState } from 'react'

import { archiveOrderItemFunction } from '../../serverFunctions/archiveOrderItemFunction/index.ts'

type Props = { readonly id: string }

export function ArchiveOrderItem({ id }: Props) {
	const [answer, archive, isPending] = useActionState(() => archiveOrderItemFunction(id), null)
	return (
		<div>
			<button type="button" disabled={isPending} onClick={() => startTransition(archive)}>
				Archive
			</button>
			{answer?.status === 'failed' && <p role="alert">This could not be archived.</p>}
		</div>
	)
}
