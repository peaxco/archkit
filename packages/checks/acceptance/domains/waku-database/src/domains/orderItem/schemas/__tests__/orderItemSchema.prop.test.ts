import { fc, test } from '@fast-check/vitest'
import { expect } from 'vitest'

import { orderItemSchema } from '../orderItemSchema.ts'

const id = fc.uuid({ version: 4 })
const archivedAt = fc.date({ noInvalidDate: true })

test.prop([id, archivedAt])('drops the archive date of an active one, and keeps it when archived', (id, archivedAt) => {
	expect(orderItemSchema.parse({ status: 'active', id, archivedAt: null })).toEqual({ status: 'active', id })
	expect(orderItemSchema.parse({ status: 'archived', id, archivedAt })).toEqual({
		status: 'archived',
		id,
		archivedAt,
	})
})

test.prop([id])('never accepts an archived one without its date', id => {
	expect(orderItemSchema.safeParse({ status: 'archived', id, archivedAt: null }).success).toBe(false)
})
