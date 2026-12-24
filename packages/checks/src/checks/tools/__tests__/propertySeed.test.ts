import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { expect, it } from 'vitest'

import { PACKAGE_ROOT } from '../../../lib/ownFiles.ts'
import { createProject } from '../../../testing/createProject.ts'

const PROPERTY_SEED = pathToFileURL(path.join(PACKAGE_ROOT, 'configs/propertySeed.mjs')).href

/** As much of both packages as this is about. The acceptance suite has the real ones. */
const PACKAGES = {
	'node_modules/fast-check/package.json': '{ "type": "module", "exports": "./index.js" }',
	'node_modules/fast-check/index.js': `let settings = {}
export const configureGlobal = next => { settings = next }
export const readConfigureGlobal = () => settings
`,
	'node_modules/@fast-check/vitest/package.json': '{ "type": "module", "exports": "./index.js" }',
	'node_modules/@fast-check/vitest/index.js': `import * as fc from 'fast-check'
export { fc }
export const settings = () => fc.readConfigureGlobal()
`,
}

/** What the property tests of a project go by, once its test file has run this. */
function settingsAfter(code: string): unknown {
	const { root } = createProject({ kind: 'monorepo' }, PACKAGES)
	const script = `import { fc, settings } from '@fast-check/vitest'\n${code}\nconsole.log(JSON.stringify(settings()))`
	const args = ['--import', PROPERTY_SEED, '--input-type=module', '-e', script]
	return JSON.parse(execFileSync(process.execPath, args, { cwd: root, encoding: 'utf8' }))
}

it('gives every property test the same seed', () => {
	expect(settingsAfter('')).toEqual({ seed: 1 })
})

it.each([
	['its other settings', '{ numRuns: 20 }', { numRuns: 20, seed: 1 }],
	['a seed of its own', '{ seed: 42 }', { seed: 42 }],
])('leaves a project %s', (_name, settings, expected) => {
	expect(settingsAfter(`fc.configureGlobal(${settings})`)).toEqual(expected)
})
