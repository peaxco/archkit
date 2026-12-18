import { expect, it, vi } from 'vitest'

import { ConfigError } from '../../../lib/config.ts'
import { createProject } from '../../../testing/createProject.ts'
import { verify } from '../verify.ts'

const fails = vi.hoisted((): { with: Error | null } => ({ with: null }))

vi.mock('../../layers/layers.ts', () => ({
	layers: () => {
		if (fails.with !== null) {
			throw fails.with
		}
		return { status: 'passed', check: 'layers' }
	},
}))

/** The project's own tools would run otherwise, and they are tested elsewhere. */
vi.mock('../../tools/catalog.ts', async original => ({
	...(await original<typeof import('../../tools/catalog.ts')>()),
	TOOLS: [],
}))

const PROJECT = { 'src/domains/.gitkeep': '' }

it('reports a check that throws as crashed, and still runs the checks after it', () => {
	fails.with = new TypeError('boom')
	const [report] = verify(createProject({ kind: 'frontend' }, PROJECT).root, 'fast', () => {})
	expect(report?.results.map(({ check, status }) => `${check} ${status}`)).toEqual([
		'setup failed',
		'structure passed',
		'layers crashed',
	])
	expect(report?.results[2]).toMatchObject({ error: expect.stringContaining('TypeError: boom') })
})

it("lets a config that can't be read stop verify with its own message", () => {
	fails.with = new ConfigError('archkit.json is not valid')
	expect(() => verify(createProject({ kind: 'frontend' }, PROJECT).root, 'fast', () => {})).toThrow(ConfigError)
})
