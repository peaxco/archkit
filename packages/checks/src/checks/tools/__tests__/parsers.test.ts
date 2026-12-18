import { expect, it } from 'vitest'

import {
	parseBiome,
	parseCrap,
	parseFallow,
	parseFallowSecurity,
	parseGitleaks,
	parseSquawk,
	parseTsc,
} from '../parsers.ts'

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

it('leaves out an added suppression at warn, which a reviewer reads, and keeps other warnings', () => {
	const output = [
		'added-suppression:scripts/smoke.ts:41:fallow-ignore,severity=warn',
		'added-suppression:src/a.ts:3:fallow-ignore,severity=error',
		'weakened-tests:src/a.test.ts:4:test removed,severity=warn,kind=test-removed',
	].join('\n')
	expect(places(parseFallow(output, '/app'))).toEqual([
		'fallow/added-suppression src/a.ts:3',
		'fallow/weakened-tests src/a.test.ts:4',
	])
})

it('says what an untested file or export is, and leaves out the summary of coverage gaps', () => {
	const output = [
		'coverage-gap-summary:runtime_files=12,covered_files=11,file_coverage_pct=91.7',
		'untested-file:src/lib/a.ts:value_exports=1',
		'untested-export:src/lib/a.ts:3:parseAmount',
	].join('\n')
	expect(parseFallow(output, '/app')).toMatchObject([
		{
			rule: 'fallow/untested-file',
			file: 'src/lib/a.ts',
			line: 1,
			message: 'No test imports this file, so nothing checks it.',
		},
		{
			rule: 'fallow/untested-export',
			file: 'src/lib/a.ts',
			line: 3,
			message: 'No test imports this export, so nothing checks it.',
		},
	])
})

it('reads the places where outside data may reach something dangerous', () => {
	const report = {
		gate: { mode: 'new', verdict: 'fail', new_count: 1 },
		security_findings: [
			{
				category: 'command-injection',
				path: 'src/app/run.ts',
				line: 43,
				evidence: 'Untrusted source reaches this sink.',
			},
		],
	}
	expect(parseFallowSecurity(`warning: slow\n${JSON.stringify(report)}\n`, '/app')).toMatchObject([
		{
			rule: 'security/command-injection',
			file: 'src/app/run.ts',
			line: 43,
			message: 'Untrusted source reaches this sink.',
			fix: expect.stringContaining('fallow-ignore-next-line security-sink'),
		},
	])
})

it('finds nothing in a security answer that is not its report', () => {
	expect(parseFallowSecurity('{"error":true,"message":"no diff"}', '/app')).toEqual([])
	expect(parseFallowSecurity('Error: { not json', '/app')).toEqual([])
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

it('says what is wrong with an export that only tests use', () => {
	expect(parseFallow('test-only-export:src/lib/a.ts:8:validate', '/app')).toEqual([
		{
			rule: 'fallow/test-only-export',
			file: 'src/lib/a.ts',
			line: 8,
			message: 'Outside its own file, only tests use validate.',
			fix: expect.stringContaining('drop `export` and test it through the function that does'),
		},
	])
})

it('asks to move the test when only a test outside the folder needs a line of its index.ts', () => {
	expect(parseFallow('test-only-export:src/utils/index.ts:1:half', '/app')).toMatchObject([
		{ message: 'Only tests use half from this index.ts.', fix: expect.stringContaining('Move those tests') },
	])
})

it('leaves out which files change together: fallow prints it beside the findings, and it fails nothing', () => {
	const line = 'change-coupling:src/app/a.ts:src/env.ts:degree=0.91,shared=5,commits_a=5,commits_b=6,strong=true'
	expect(parseFallow(line, '/app')).toEqual([])
})

it('reports only the functions that measured coverage puts over the CRAP limit', () => {
	const output = [
		'health-score:100.0:A',
		'high-complexity:src/a.ts:17:describeError:cyclomatic=7,cognitive=6,severity=moderate,exceeded=crap,crap=31.2',
		'high-complexity:src/b.ts:4:parse:cyclomatic=18,cognitive=9,severity=high,exceeded=cyclomatic+crap,crap=40.0',
		'high-complexity:src/c.ts:9:render:cyclomatic=16,cognitive=20,severity=high,exceeded=cyclomatic,crap=16.0',
		'file-score:src/a.ts:mi=91.7,crap_max=31.2',
	].join('\n')
	expect(parseCrap(output, '/app')).toMatchObject([
		{
			rule: 'coverage/crap',
			file: 'src/a.ts',
			line: 17,
			message: expect.stringMatching(/^describeError .*CRAP 31.2/),
		},
		{ rule: 'coverage/crap', file: 'src/b.ts', line: 4, message: expect.stringMatching(/^parse .*CRAP 40.0/) },
	])
})
