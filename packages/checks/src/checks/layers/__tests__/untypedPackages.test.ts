import { expect, it } from 'vitest'

import { BACKEND, summary } from '../../../testing/createProject.ts'
import { createTypedProject, TSCONFIG } from '../../../testing/createTypedProject.ts'
import { layers } from '../layers.ts'

/** As NodeNext reads it: a package of ES modules has to name the files it imports with their extension. */
const { compilerOptions, ...rest } = JSON.parse(TSCONFIG)
const NODE = JSON.stringify({
	...rest,
	compilerOptions: { ...compilerOptions, module: 'NodeNext', moduleResolution: 'NodeNext', skipLibCheck: true },
})

const PACKAGE = {
	'package.json': '{"type":"module"}',
	'tsconfig.json': NODE,
	'node_modules/sdk/package.json': '{"name":"sdk","type":"module","exports":{".":{"types":"./index.d.ts"}}}',
	'node_modules/sdk/read.d.ts': 'export declare function read(url: string): string\nexport type Answer = string',
	'node_modules/sdk/own.d.ts': 'export declare const inside: number',
}
const BROKEN = "export { read, type Answer } from './read'\nexport * as own from './own.js'\nexport declare const ok: 1"

const check = (index: string, files: Record<string, string>) =>
	summary(layers(createTypedProject(BACKEND, { ...PACKAGE, 'node_modules/sdk/index.d.ts': index, ...files })))

it.each(["import { read } from 'sdk'", "import { read as get } from 'sdk'", "import type { Answer } from 'sdk'"])(
	'reports a package whose type files do not find each other: %s',
	code => {
		expect(check(BROKEN, { 'src/app/a.ts': `\n${code}` })).toEqual(['layers/untyped-package src/app/a.ts:2'])
	},
)

it('reports a package once', () => {
	const code = "import { read, type Answer } from 'sdk'"
	expect(check(BROKEN, { 'src/app/a.ts': code, 'src/app/b.ts': code })).toEqual([
		'layers/untyped-package src/app/a.ts:1',
	])
})

it.each([
	['a package whose files name each other', BROKEN.replace('./read', './read.js'), "import { read } from 'sdk'"],
	['what still has its type', BROKEN, "import { ok } from 'sdk'"],
	['a namespace', BROKEN, "import type { own } from 'sdk'"],
	['a name the package does not have, which the type check reports', BROKEN, "import { nothing } from 'sdk'"],
	['a package that is missing, which the type check reports', BROKEN, "import { read } from 'other'"],
])('accepts %s', (_name, index, code) => {
	expect(check(index, { 'src/app/a.ts': code })).toEqual(['passed'])
})
