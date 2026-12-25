import { existsSync, readdirSync } from 'node:fs'
import path from 'node:path'

import { afterEach, expect, it } from 'vitest'

import { exampleProject, failures, removeGenerated, scaffold } from '../support/generate.ts'

const EVALS = path.resolve(import.meta.dirname, '../../../../evals')

afterEach(removeGenerated)

it.each(['backend', 'frontend', 'waku', 'library'] as const)('the %s example passes the fast checks', kind => {
	expect(failures(exampleProject(kind), 'fast')).toEqual([])
})

/** What the fast checks find in an eval's project on purpose, because the eval is about it. */
const PLANTED: Readonly<Record<string, readonly string[]>> = {
	'review-mixed-tests': [
		'fallow/low-signal-test src/domains/user/actions/__tests__/getUser.test.ts',
		'structure/fakes-own-code src/domains/user/actions/__tests__/getUser.test.ts',
	],
}

/** Evals that start where archkit isn't: one starts a project, one checks that no skill is used. */
const WITHOUT_ARCHKIT = new Set(['init-new-api', 'no-trigger'])

/** An eval about one mistake must not hand the agent others: its project finds only what was planted. */
it.each(readdirSync(EVALS).filter(name => !name.includes('.')))(
	'the %s eval starts from the project it means',
	name => {
		const root = scaffold(path.join(EVALS, name, 'create-project.sh'))
		expect(existsSync(path.join(root, 'archkit.json'))).toBe(!WITHOUT_ARCHKIT.has(name))
		if (WITHOUT_ARCHKIT.has(name)) {
			return
		}
		expect(failures(root, 'fast').sort()).toEqual([...(PLANTED[name] ?? [])].sort())
	},
)
