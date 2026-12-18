import { readdirSync } from 'node:fs'
import path from 'node:path'

import { afterEach, expect, it } from 'vitest'

import { exampleProject, failures, removeGenerated, scaffold } from '../support/generate.ts'

const EVALS = path.resolve(import.meta.dirname, '../../../../evals')

afterEach(removeGenerated)

it.each(['backend', 'frontend'] as const)('the %s example passes the fast checks', kind => {
	expect(failures(exampleProject(kind), 'fast')).toEqual([])
})

/** What the fast checks find in an eval's project on purpose, because the eval is about it. */
const PLANTED: Readonly<Record<string, readonly string[]>> = {
	'review-mixed-tests': ['fallow/low-signal-test src/domains/user/actions/__tests__/getUser.test.ts'],
}

/** An eval about one mistake must not hand the agent others: its project finds only what was planted. */
it.each(readdirSync(EVALS).filter(name => !name.includes('.')))(
	'the %s eval starts from the project it means',
	name => {
		const found = failures(scaffold(path.join(EVALS, name, 'create-project.sh')), 'fast')
		expect(found.sort()).toEqual([...(PLANTED[name] ?? [])].sort())
	},
)
