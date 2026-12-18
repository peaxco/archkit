import { expect, it } from 'vitest'

import { BACKEND, createProject, FRONTEND, summary } from '../../../testing/createProject.ts'
import { structure } from '../structure.ts'

const ERRORS = {
	'src/domains/user/index.ts': '',
	'src/domains/user/constants.ts':
		"export const userError = defineErrors({ USER_NOT_FOUND: 404, 'USER_DISABLED': 409, EMAIL_TAKEN: 409 })",
}

const check = (files: Record<string, string>, config: object = BACKEND) =>
	summary(structure(createProject(config, { ...ERRORS, ...files })))

const SOME = "export const CODES = ['USER_NOT_FOUND', 'USER_DISABLED', 'INTERNAL_ERROR']"
const ALL = "export const CODES = ['USER_NOT_FOUND', 'USER_DISABLED', 'EMAIL_TAKEN']"

it('reports error codes of a domain that are written again outside the domains', () => {
	expect(check({ 'src/utils/index.ts': `\n${SOME}` })).toEqual([
		'structure/repeated-error-codes src/utils/index.ts:2',
	])
	expect(check({ 'src/app/openApi.ts': ALL })).toEqual(['structure/repeated-error-codes src/app/openApi.ts:1'])
})

it.each([
	['some codes that the app chose', { 'src/app/retry.ts': SOME }],
	[
		'some codes, one of them the only one of its domain',
		{
			'src/domains/pay/constants.ts': 'export const payError = defineErrors({ PAY_REFUSED: 402 })',
			'src/app/retry.ts': "export const RETRY = ['PAY_REFUSED', 'USER_DISABLED']",
		},
	],
	['one code', { 'src/utils/index.ts': "export const CODES = ['USER_NOT_FOUND']" }],
	['the list itself', { 'src/app/errorCodes.ts': 'export const errorCodes = [...userError.codes]' }],
	['other texts', { 'src/utils/index.ts': "export const CODES = ['INTERNAL_ERROR', 'NOT_FOUND']" }],
	['the codes one route answers with', { 'src/domains/user/types/codes.ts': ALL }],
	['tests', { 'src/app/__tests__/a.test.ts': ALL }],
	['the helpers of tests', { 'src/testing/codes.ts': ALL }],
])('accepts %s', (_name, files) => {
	expect(check(files)).toEqual(['passed'])
})

it('checks backends only', () => {
	expect(check({ 'src/utils/index.ts': ALL }, FRONTEND)).toEqual(['passed'])
})
