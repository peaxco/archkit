import { expect, it, vi } from 'vitest'

import { ConfigError } from '../../../lib/config.ts'
import { createProject } from '../../../testing/createProject.ts'
import { FAST_CHECK_NAMES, verify } from '../verify.ts'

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
const FAST = { stage: 'fast', only: new Set<string>() } as const

it('reports a check that throws as crashed, and still runs the checks after it', () => {
	fails.with = new TypeError('boom')
	const [report] = verify(createProject({ kind: 'frontend' }, PROJECT).root, FAST, () => {})
	expect(report?.results.map(({ check, status }) => `${check} ${status}`)).toEqual([
		'setup failed',
		'structure passed',
		'layers crashed',
		'packageRules skipped',
	])
	expect(report?.results[2]).toMatchObject({ error: expect.stringContaining('TypeError: boom') })
})

it("lets a config that can't be read stop verify with its own message", () => {
	fails.with = new ConfigError('archkit.json is not valid')
	expect(() => verify(createProject({ kind: 'frontend' }, PROJECT).root, FAST, () => {})).toThrow(ConfigError)
})

it('runs only the checks it is asked for, from either stage, and times each', () => {
	fails.with = null
	const only = { stage: 'fast', only: new Set(['layers']) } as const
	const [report] = verify(createProject({ kind: 'frontend' }, PROJECT).root, only, () => {})
	expect(report?.results).toEqual([{ status: 'passed', check: 'layers', durationMs: expect.any(Number) }])
})

it('knows which checks are fast, so a full run that fails only in a slow one still counts as a fast pass', () => {
	expect(FAST_CHECK_NAMES).toContain('layers')
	expect(FAST_CHECK_NAMES).not.toContain('mutation')
})
