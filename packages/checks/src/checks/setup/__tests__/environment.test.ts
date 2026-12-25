import { symlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { expect, it } from 'vitest'

import { createFolder } from '../../../testing/createProject.ts'
import { TSCONFIG } from '../../../testing/createTypedProject.ts'
import { checkEnvironmentExample } from '../environment.ts'
import { envVariables } from '../envVariables.ts'

const PACKAGES = path.resolve(import.meta.dirname, '../../../../../../node_modules')

/** With the real Zod, because its types are what this reads. */
const createApp = (code: string, example = '') => {
	const root = createFolder({
		'.env.example': example,
		'tsconfig.json': TSCONFIG,
		'src/shared.ts': "import { z } from 'zod'\nexport const shared = z.object({ A: z.string() })",
		'src/env.ts': `import { z } from 'zod'\nimport { shared } from './shared.ts'\n${code}`,
	})
	symlinkSync(PACKAGES, path.join(root, 'node_modules'))
	return root
}

const variables = (code: string) => envVariables(createApp(code), 'src/env.ts', 'envSchema')

it.each([
	"const envSchema = z.object({ A: z.string(), 'B': z.object({ inner: z.string() }) })",
	'const envSchema = z.object({ A: z.string().optional(), B: z.coerce.number().default(1) })',
	'const envSchema = shared.extend({ B: z.url() }).strict()',
	'const envSchema = z.looseObject({ ...shared.shape, B: z.url() })',
	'const envSchema = z.object({ A: z.string(), B: z.url(), C: z.url() }).pick({ A: true, B: true })',
	'const envSchema = shared.and(z.object({ B: z.url() }))',
	"const envSchema = z.union([shared, z.object({ A: z.literal('a'), B: z.url() })])",
	'const envSchema = z.object({ A: z.string(), B: z.url() }).refine(() => true).transform(env => ({ c: env.A }))',
])('reads every variable of %s', code => {
	expect(variables(code)).toEqual(['A', 'B'])
})

it('reads a schema without variables', () => {
	expect(variables('const envSchema = z.object({})')).toEqual([])
})

it.each([
	'const other = z.object({ A: z.string() })',
	'const envSchema = { A: z.string() }',
	'const envSchema = z.record(z.string(), z.string())',
	'const envSchema = z.string()',
	'const envSchema = z.preprocess(env => env, shared)',
	'const envSchema = missing.extend({ B: z.url() })',
])('does not guess when it cannot read %s', code => {
	expect(variables(code)).toBeNull()
})

it('compares .env.example with the schema in both directions', () => {
	const root = createApp('const envSchema = shared.extend({ PORT: z.string() })', 'PORT=3000\nOLD_NAME=1\n')
	expect(checkEnvironmentExample(root, 'backend').map(({ message }) => message)).toEqual([
		'A is missing.',
		'OLD_NAME is not in envSchema.',
	])
})

it('also reads what the browser of a Waku app may know', () => {
	const root = createApp('const envSchema = z.object({ A: z.string() })', 'A=1\n')
	writeFileSync(
		path.join(root, 'src/publicEnv.ts'),
		"import { z } from 'zod'\nconst envSchema = z.object({ WAKU_PUBLIC_API: z.url() })",
	)
	const messages = checkEnvironmentExample(root, 'waku').map(({ message }) => message)
	expect(messages).toEqual(['WAKU_PUBLIC_API is missing.'])
})

it('leaves a file of that name to any other kind of project', () => {
	const root = createApp('const envSchema = z.object({ A: z.string() })', 'A=1\n')
	writeFileSync(path.join(root, 'src/publicEnv.ts'), "export const publicEnv = { title: 'Demo' }")
	expect(checkEnvironmentExample(root, 'frontend')).toEqual([])
	expect(checkEnvironmentExample(root, 'backend')).toEqual([])
})
