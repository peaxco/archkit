import { expect, it } from 'vitest'

import { BACKEND, createProject, summary } from '../../../testing/createProject.ts'
import { structure } from '../structure.ts'

const MARKET = 'src/domains/market'
const RECIPE = 'src/domains/recipe'
const ID = 'export const idSchema = z.string()'

const check = (files: Record<string, string>) =>
	summary(structure(createProject(BACKEND, { [`${MARKET}/index.ts`]: '', [`${RECIPE}/index.ts`]: '', ...files })))

it('reports a schema that two domains define, also when the copies differ or the files have other names', () => {
	const files = {
		[`${MARKET}/schemas/idSchema.ts`]: ID,
		[`${RECIPE}/schemas/ids.ts`]: `export const otherSchema = 1\n${ID}.max(64)`,
	}
	expect(check(files)).toEqual([`structure/copied-schema ${RECIPE}/schemas/ids.ts:2`])
})

it('reports each copy once', () => {
	const files = {
		'src/domains/wallet/index.ts': '',
		[`${MARKET}/schemas/idSchema.ts`]: ID,
		[`${RECIPE}/schemas/idSchema.ts`]: ID,
		'src/domains/wallet/schemas/idSchema.ts': ID,
	}
	expect(check(files)).toEqual([
		`structure/copied-schema ${RECIPE}/schemas/idSchema.ts:1`,
		'structure/copied-schema src/domains/wallet/schemas/idSchema.ts:1',
	])
})

it('accepts a schema that is shared, a type with the same name, and other folders', () => {
	const files = {
		[`${MARKET}/schemas/idSchema.ts`]: ID,
		[`${MARKET}/schemas/index.ts`]: "export { idSchema } from './idSchema.ts'",
		[`${RECIPE}/schemas/recipeSchema.ts`]:
			"import { idSchema } from '@/domains/market/schemas/index.ts'\nexport const recipeSchema = { idSchema }",
		[`${RECIPE}/schemas/rows.ts`]: 'export type idSchema = string',
		[`${RECIPE}/models/idSchema.ts`]: ID,
	}
	expect(check(files)).toEqual(['passed'])
})
