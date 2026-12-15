import { fc, test } from '@fast-check/vitest'
import { expect } from 'vitest'

import { __domain__Schema } from '../__domain__Schema.ts'

const years = { min: new Date('2000-01-01'), max: new Date('2100-01-01'), noInvalidDate: true }

test.prop([fc.uuid({ version: 4 }), fc.date(years)])('reads the date that JSON turned into text', (id, archivedAt) => {
	const sent: unknown = JSON.parse(JSON.stringify({ status: 'archived', id, archivedAt }))
	expect(__domain__Schema.parse(sent)).toEqual({ status: 'archived', id, archivedAt })
})
