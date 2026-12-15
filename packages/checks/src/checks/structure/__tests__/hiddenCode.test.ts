import { expect, it } from 'vitest'

import { BACKEND, createProject, FRONTEND, summary } from '../../../testing/createProject.ts'
import { structure } from '../structure.ts'

const check = (files: Record<string, string>, config: object = BACKEND) =>
	summary(structure(createProject(config, files)))

it.each(['coverage', 'dist', 'drizzle'])('refuses a folder called %s in src, because tools skip it', name => {
	expect(check({ [`src/lib/${name}/a/b.ts`]: '', [`src/lib/${name}/c.ts`]: '' })).toEqual([
		`structure/skipped-folder src/lib/${name}:1`,
	])
	expect(check({ [`${name}/a.ts`]: '' })).toEqual(['passed'])
})

it('accepts the folder that archkit.json names for migrations', () => {
	expect(check({ 'src/db/drizzle/0000.sql': '' }, { ...BACKEND, migrations: 'src/db/drizzle' })).toEqual(['passed'])
})

it.each(['js', 'jsx', 'mjs', 'cjs', 'mts', 'cts'])(
	'refuses a .%s file in src, which our checks would not read',
	type => {
		expect(check({ [`src/utils/a.${type}`]: '' }, FRONTEND)).toEqual([`structure/file-type src/utils/a.${type}:1`])
		expect(check({ [`a.config.${type}`]: '', [`src/generated/a.${type}`]: '' }, FRONTEND)).toEqual(['passed'])
	},
)
