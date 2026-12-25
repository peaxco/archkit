'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'

import type { Answer } from '@/lib/answer/index.ts'

import { changeDraftSchema } from '../../schemas/draftSchema.ts'
import { changeDraftFunction } from '../../serverFunctions/changeDraftFunction/index.ts'
import { describeChangeDraftError } from '../../utils/index.ts'
import type { Draft } from '../../index.ts'

type Props = { readonly draft: Pick<Draft, 'id' | 'subject' | 'body'> }

export function ChangeDraft({ draft }: Props) {
	const [answer, setAnswer] = useState<Answer<Draft> | null>(null)
	const { register, handleSubmit, formState } = useForm({
		resolver: zodResolver(changeDraftSchema),
		defaultValues: { id: draft.id, subject: draft.subject, body: draft.body },
	})
	const refusal = answer?.status === 'failed' ? describeChangeDraftError(answer.code) : null
	const problem = formState.errors.subject?.message ?? refusal
	return (
		<form noValidate onSubmit={handleSubmit(async input => setAnswer(await changeDraftFunction(input)))}>
			<label htmlFor="subject">Subject</label>
			<input id="subject" {...register('subject')} />
			<label htmlFor="body">Text</label>
			<textarea id="body" {...register('body')} />
			<button type="submit" disabled={formState.isSubmitting}>
				Save
			</button>
			{answer?.status === 'done' && !problem ? <p role="status">Saved.</p> : null}
			{problem ? <p role="alert">{problem}</p> : null}
		</form>
	)
}
