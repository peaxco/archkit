import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { afterEach, expect, it } from 'vitest'
import { z } from 'zod'

import { addLibrary, failures, generate, removeGenerated, run } from './support/generate.ts'

afterEach(removeGenerated)

const objectSchema = z.record(z.string(), z.unknown())

/** Adds these fields to a JSON file. */
function extend(file: string, fields: object): void {
	const before = objectSchema.parse(JSON.parse(readFileSync(file, 'utf8')))
	writeFileSync(file, `${JSON.stringify({ ...before, ...fields }, null, '\t')}\n`)
}

/** The app that init makes imports cors, and the library exports clamp. */
const rules = (replacement: string) =>
	`${JSON.stringify({
		version: 1,
		useInstead: [
			{
				id: 'cors',
				modules: [{ name: 'hono/cors', only: ['cors'] }],
				use: { entry: '@demo/pricing', names: [replacement] },
				reason: 'It knows the addresses of every app.',
			},
		],
	})}\n`

it('applies the rules that a package of the monorepo brings to the app that names it, and to no other', () => {
	const root = generate('--monorepo --backend')
	const library = addLibrary(root, 'pricing')
	const app = path.join(root, 'apps/api')
	const found = () =>
		failures(root, 'fast').filter(line => line.startsWith('packageRules/') || line.startsWith('fallow/unused-dep'))
	writeFileSync(path.join(library, 'archkit.rules.json'), rules('clamp'))
	expect(found()).toEqual([])

	extend(path.join(app, 'archkit.json'), { rulesFrom: ['@demo/pricing'] })
	expect(found()).toEqual(['packageRules/not-a-dependency archkit.json'])

	const manifest = objectSchema.parse(JSON.parse(readFileSync(path.join(app, 'package.json'), 'utf8')))
	const dependencies = objectSchema.parse(manifest['dependencies'])
	extend(path.join(app, 'package.json'), { dependencies: { ...dependencies, '@demo/pricing': 'workspace:*' } })
	run(root, 'yarn', ['install'])
	expect(found()).toEqual(['packageRules/@demo/pricing/cors src/app/createApp.ts'])

	writeFileSync(path.join(library, 'archkit.rules.json'), rules('gone'))
	expect(found()).toEqual([
		'packageRules/missing-export archkit.json',
		'packageRules/@demo/pricing/cors src/app/createApp.ts',
	])
})
