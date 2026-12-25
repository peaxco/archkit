import { fc, test } from '@fast-check/vitest'
import { expect } from 'vitest'

import { changeDraftSchema, draftSchema } from '../draftSchema.ts'

const id = fc.uuid({ version: 4 })
const blank = fc.stringMatching(/^ *$/)

test.prop([id, blank, fc.string()])('wants a subject that says something', (id, subject, body) => {
	expect(changeDraftSchema.safeParse({ id, subject, body }).success).toBe(false)
	expect(changeDraftSchema.parse({ id, subject: `${subject}a `, body })).toEqual({ id, subject: 'a', body })
})

test.prop([id, id])('never takes a sent one without its date', (id, ownerId) => {
	const draft = { status: 'sent', id, ownerId, subject: 'Hello', body: '', sentAt: null }
	expect(draftSchema.safeParse(draft).success).toBe(false)
	expect(draftSchema.parse({ ...draft, status: 'open' })).not.toHaveProperty('sentAt')
})
