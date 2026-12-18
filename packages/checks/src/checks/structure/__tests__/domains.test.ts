import { expect, it } from 'vitest'

import { BACKEND, createProject, FRONTEND, summary } from '../../../testing/createProject.ts'
import { structure } from '../structure.ts'

const check = (config: object, files: Record<string, string>) => summary(structure(createProject(config, files)))

const INDEX = { 'src/domains/user/index.ts': '' }

it('accepts a backend domain with every allowed folder', () => {
	const files = {
		...INDEX,
		'src/domains/user/actions/disableUser.ts': '',
		'src/domains/user/models/users.ts': '',
		'src/domains/user/routes/index.ts': '',
		'src/domains/user/routes/disableUser/index.ts': '',
		'src/domains/user/routes/disableUser/__tests__/disableUser.test.ts': '',
		'src/domains/user/constants.ts': '',
		'src/utils/index.ts': '',
		'src/utils/notReachable.ts': '',
		'src/db/client.ts': '',
	}
	expect(check(BACKEND, files)).toEqual(['passed'])
})

it('rejects folders and files a domain may not have', () => {
	expect(check(BACKEND, { ...INDEX, 'src/domains/user/services/a.ts': '', 'src/domains/user/user.ts': '' })).toEqual([
		'structure/unknown-domain-folder src/domains/user/services/a.ts:1',
		'structure/file-in-domain-root src/domains/user/user.ts:1',
	])
})

it('allows different folders on each side', () => {
	expect(check(FRONTEND, { ...INDEX, 'src/domains/user/models/a.ts': '' })).toEqual([
		'structure/unknown-domain-folder src/domains/user/models/a.ts:1',
	])
	expect(check(FRONTEND, { ...INDEX, 'src/domains/user/api/a.ts': '' })).toEqual(['passed'])
})

it('rejects code grouped by kind outside domains', () => {
	expect(check(BACKEND, { 'src/models/user.ts': '' })).toEqual([
		'structure/layer-outside-domain src/models/user.ts:1',
	])
})

it('requires a camelCase name for each domain', () => {
	expect(check(BACKEND, { 'src/domains/User/models/a.ts': '' })).toEqual(['structure/folder-name src/domains/User:1'])
})

it('requires an index, tests and PascalCase for each feature', () => {
	const files = {
		...INDEX,
		'src/domains/user/features/login/form.tsx': '',
		'src/domains/user/features/Loose.tsx': '',
	}
	expect(check(FRONTEND, files)).toEqual([
		'structure/loose-unit-file src/domains/user/features/Loose.tsx:1',
		'structure/missing-unit-index src/domains/user/features/login:1',
		'structure/missing-unit-tests src/domains/user/features/login:1',
		'structure/folder-name src/domains/user/features/login:1',
	])
})

it('ignores generated files', () => {
	expect(check(BACKEND, { 'src/models/generated/a.ts': '', 'src/models/b.gen.ts': '' })).toEqual(['passed'])
})
