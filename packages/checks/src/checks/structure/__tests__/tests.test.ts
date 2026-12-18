import { expect, it } from 'vitest'

import { BACKEND, createProject, FRONTEND, summary } from '../../../testing/createProject.ts'
import { structure } from '../structure.ts'

const INDEX = { 'src/domains/user/index.ts': '', 'src/domains/user/utils/index.ts': '' }
const FEATURE = {
	...INDEX,
	'src/domains/user/features/Login/index.ts': '',
	'src/domains/user/features/Login/__tests__/signsIn.test.tsx': '',
}

const check = (config: object, ...files: string[]) =>
	summary(structure(createProject(config, { ...FEATURE, ...Object.fromEntries(files.map(file => [file, ''])) })))

it.each([
	'src/domains/user/__tests__/signUp.e2e.ts',
	'src/app/__tests__/app.e2e.ts',
	'src/domains/user/utils/__tests__/formatName.prop.test.ts',
	'src/domains/user/api/__tests__/fetchUser.live.test.ts',
	'src/domains/user/components/__tests__/Avatar.visual.test.tsx',
	'src/domains/user/features/Login/__tests__/support/render.tsx',
	'src/utils/__tests__/notReachable.test.ts',
	'src/lib/__tests__/a.test.ts',
	'src/lib/http/__tests__/request.test.ts',
])('accepts %s', file => {
	expect(check(FRONTEND, file)).toEqual(['passed'])
})

it.each([
	['src/domains/user/utils/formatName.test.ts', 'structure/test-outside-tests-folder'],
	['src/domains/user/components/Avatar/__tests__/a.test.tsx', 'structure/tests-folder-place'],
	['src/domains/user/features/__tests__/a.test.tsx', 'structure/tests-folder-place'],
	['src/domains/user/features/Login/parts/__tests__/a.test.tsx', 'structure/tests-folder-place'],
	['src/lib/http/parts/__tests__/a.test.ts', 'structure/tests-folder-place'],
	['src/testing/http/__tests__/a.test.ts', 'structure/tests-folder-place'],
	['src/domains/user/utils/__tests__/a.spec.ts', 'structure/test-name'],
	['src/domains/user/utils/__tests__/helpers.ts', 'structure/test-name'],
	['src/domains/user/utils/__tests__/support/live/a.test.ts', 'structure/test-name'],
	['src/domains/user/features/Login/__tests__/a.e2e.ts', 'structure/e2e-place'],
])('rejects %s', (file, rule) => {
	expect(check(FRONTEND, file)).toEqual([`${rule} ${file}:1`])
})

it('does not allow component or browser tests on the backend', () => {
	const project = createProject(BACKEND, { ...INDEX, 'src/domains/user/utils/__tests__/a.visual.test.tsx': '' })
	expect(summary(structure(project))).toEqual([
		'structure/test-name src/domains/user/utils/__tests__/a.visual.test.tsx:1',
	])
})
