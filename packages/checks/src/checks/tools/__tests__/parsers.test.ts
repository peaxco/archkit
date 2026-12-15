import { expect, it } from 'vitest'

import { parseBiome, parseFallow, parseGitleaks, parseSquawk, parseTsc } from '../parsers.ts'

const places = (findings: readonly { rule: string; file: string; line: number }[]) =>
	findings.map(({ rule, file, line }) => `${rule} ${file}:${line}`)

it('reads TypeScript errors', () => {
	const output = "src/a.ts(12,5): error TS2322: Type 'string' is not assignable.\nFound 1 error."
	expect(places(parseTsc(output, '/app'))).toEqual(['types/TS2322 src/a.ts:12'])
})

it('reads Biome errors and shortens absolute paths', () => {
	const output = '::error title=lint/style/noEnum,file=/app/src/a.ts,line=3,endLine=3,col=1::No%0Aenums'
	expect(parseBiome(output, '/app')).toMatchObject([
		{ rule: 'biome/style/noEnum', file: 'src/a.ts', line: 3, message: 'No enums' },
	])
})

it('reads fallow findings with and without a line, and leaves out its measurements', () => {
	const output = [
		'unused-file:src/a.ts',
		'unused-export:src/b.ts:7:helper',
		'code-duplication:src/c.ts:10-25:fingerprint=x',
		'vital-signs:score=90',
		'hotspot:src/a.ts:churn=3',
	].join('\n')
	expect(places(parseFallow(output, '/app'))).toEqual([
		'fallow/unused-file src/a.ts:1',
		'fallow/unused-export src/b.ts:7',
		'fallow/code-duplication src/c.ts:10',
	])
})

it('says what to use instead of a banned import', () => {
	const output = [
		'policy-violation:src/a.ts:2:axios banned by banned-dependencies/axios',
		'policy-violation:src/domains/user/utils/b.ts:1:@hono/zod-validator banned by banned-dependencies/@hono/*',
	].join('\n')
	expect(parseFallow(output, '/app')).toMatchObject([
		{ line: 2, fix: expect.stringContaining('request() from src/lib/http') },
		{ fix: expect.stringContaining('Only routes know about HTTP') },
	])
})

it('reads squawk warnings, which count lines from 0', () => {
	const output = 'drizzle/1.sql:0:22: warning: adding-required-field a new column needs a default'
	expect(places(parseSquawk(output, '/app'))).toEqual(['unsafeMigrations/adding-required-field drizzle/1.sql:1'])
})

it('reads secrets, and says for one in the history that deleting it is not enough', () => {
	const staged = 'Finding:     token: REDACTED\nRuleID:      github-pat\nFile:        docs/a.yml\nLine:        4\n'
	const old = `${staged}Commit:      a0147f7e8828ac31\nFingerprint: a0147f7e8828ac31:docs/a.yml:github-pat:4\n`
	const output = `${staged}Fingerprint: docs/a.yml:github-pat:4\n\n${old}\n9:42PM WRN leaks found: 2`
	expect(parseGitleaks(output, '/repo')).toMatchObject([
		{ rule: 'secrets/github-pat', file: 'docs/a.yml', line: 4, message: 'This looks like a secret.' },
		{ message: 'Commit a0147f7e8 has a secret here.', fix: expect.stringContaining('Replace it at its provider.') },
	])
})
