import { fc, test } from '@fast-check/vitest'
import { expect } from 'vitest'

import { __domain__Schema } from '../__domain__Schema.ts'

const id = fc.uuid({ version: 4 })
const archivedAt = fc.date({ noInvalidDate: true })

test.prop([id, archivedAt])('drops the archive date of an active one, and keeps it when archived', (id, archivedAt) => {
	expect(__domain__Schema.parse({ status: 'active', id, archivedAt: null })).toEqual({ status: 'active', id })
	expect(__domain__Schema.parse({ status: 'archived', id, archivedAt })).toEqual({
		status: 'archived',
		id,
		archivedAt,
	})
})

test.prop([id])('never accepts an archived one without its date', id => {
	expect(__domain__Schema.safeParse({ status: 'archived', id, archivedAt: null }).success).toBe(false)
})
