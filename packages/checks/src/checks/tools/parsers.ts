import path from 'node:path'

import { z } from 'zod'

import { parseJson } from '../../lib/parseJson.ts'
import type { Finding } from '../../lib/findings.ts'

export type Parser = (output: string, root: string) => Finding[]

const TSC_LINE = /^(.+?)\((\d+),\d+\): error (TS\d+): (.+)$/
const GITHUB_LINE = /^::(?:error|warning) title=([^,]*),file=([^,]*),line=(\d+).*?::(.*)$/
const FALLOW_LINE = /^([a-z][a-z-]+):([^:]+)(?::(\d+)(?:-\d+)?)?(?::(.*))?$/

const SQUAWK_LINE = /^([^:]+):(\d+):\d+: (?:warning|error): (\S+) (.+)$/

/** Lines of fallow's compact format that are measurements, not findings. */
const FALLOW_INFO = new Set([
	'vital-signs',
	'cyclomatic-population',
	'file-score',
	'hotspot',
	'change-coupling',
	'health-score',
	'refactoring-target',
	'coverage-gap-summary',
])

/** What no test imports. fallow names the rule coverage-gaps, but writes these two kinds of line. */
const UNTESTED: Readonly<Record<string, string>> = {
	'untested-file': 'No test imports this file, so nothing checks it.',
	'untested-export': 'No test imports this export, so nothing checks it.',
}
export const UNTESTED_FIX =
	'Test the behaviour it is there for, through the public way in. If nothing needs it, delete it.'

/** "exceeded=crap" or "exceeded=cyclomatic+crap": the score that complexity and untested code make together. */
const OVER_CRAP = /exceeded=[^,]*crap/
const DETAIL = /^([^:]*):.*\bcrap=([\d.]+)/

export const parseTsc: Parser = output =>
	matchLines(output, TSC_LINE, ([, file = '', line, code = '', message = '']) => ({
		rule: `types/${code}`,
		file,
		line: Number(line),
		message,
		fix: 'Fix the type. Do not cast or add ts-expect-error.',
	}))

export const parseBiome: Parser = (output, root) =>
	matchLines(output, GITHUB_LINE, ([, title = '', file = '', line, message = '']) => ({
		rule: `biome/${title.replace(/^lint\//, '')}`,
		file: path.isAbsolute(file) ? path.relative(root, file) : file,
		line: Number(line),
		message: decodeGithub(message),
		fix: 'Run yarn format. What is left needs a real change.',
	}))

/** Squawk counts lines from 0. */
export const parseSquawk: Parser = output =>
	matchLines(output, SQUAWK_LINE, ([, file = '', line, rule = '', message = '']) => ({
		rule: `unsafeMigrations/${rule}`,
		file,
		line: Number(line) + 1,
		message,
		fix: `See https://squawkhq.com/docs/${rule}. Edit the new migration file, or split it in two.`,
	}))

/**
 * archkit sets added-suppression to warn: a reviewer reads it in the audit, and it never fails the check. Other warnings
 * can: --fail-on-weakening fails a removed test, which fallow reports at warn.
 */
const isForReviewers = (rule: string, detail: string) =>
	rule === 'added-suppression' && /(?:^|,)severity=warn(?:,|$)/.test(detail)

/** An index.ts may name something that its own folder needs and only a test outside the folder imports. */
const onlyTestsUse = (name: string, file: string) =>
	file.endsWith('/index.ts')
		? {
				message: `Only tests use ${name} from this index.ts.`,
				fix: "Move those tests into the folder's own __tests__, import the file itself there, and delete this line.",
			}
		: {
				message: `Outside its own file, only tests use ${name}.`,
				fix: 'If its file uses it, drop `export` and test it through the function that does. If not, delete it together with its tests, or use it: code for later is added with what calls it.',
			}

export const parseFallow: Parser = output =>
	matchLines(output, FALLOW_LINE, ([, rule = '', file = '', line, detail = '']) => {
		if (FALLOW_INFO.has(rule) || isForReviewers(rule, detail)) {
			return null
		}
		const untested = UNTESTED[rule]
		if (untested !== undefined) {
			return { rule: `fallow/${rule}`, file, line: Number(line ?? 1), message: untested, fix: UNTESTED_FIX }
		}
		if (rule === 'test-only-export') {
			return {
				rule: `fallow/${rule}`,
				file,
				line: Number(line ?? 1),
				...onlyTestsUse(detail, file),
			}
		}
		return {
			rule: `fallow/${rule}`,
			file,
			line: Number(line ?? 1),
			message: detail === '' ? rule.replaceAll('-', ' ') : detail,
			fix: `Run "yarn fallow explain ${rule}" for how to fix it.`,
		}
	})

const securityReport = z.object({
	security_findings: z.array(
		z.object({ path: z.string(), line: z.number(), category: z.string(), evidence: z.string() }),
	),
})

/**
 * fallow security answers in JSON, warnings around it. Each item is a place the change adds where outside data may reach
 * something dangerous: a candidate, so the fix says how to tell and what to do when it is safe.
 */
export const parseFallowSecurity: Parser = output => {
	const start = output.indexOf('{')
	const end = output.lastIndexOf('}')
	const parsed = securityReport.safeParse(
		start === -1 || end < start ? null : parseJson(output.slice(start, end + 1)),
	)
	return parsed.success
		? parsed.data.security_findings.map(({ path: file, line, category, evidence }) => ({
				rule: `security/${category}`,
				file,
				line,
				message: evidence,
				fix:
					"If outside data can reach it, check it with a schema or escape it first. If it can't, put " +
					'"// fallow-ignore-next-line security-sink -- <why it is safe>" above it, with the real reason. ' +
					'Not fallow-ignore-file: verify refuses that.',
			}))
		: []
}

/** One block for each secret. The secret itself is hidden by --redact. Only one in the history names a commit. */
export const parseGitleaks: Parser = output =>
	output.split(/^Finding:/m).flatMap(block => {
		const read = (name: string) => new RegExp(`^${name}:\\s+(.+)$`, 'm').exec(block)?.[1] ?? ''
		const [rule, file, commit, fingerprint] = [read('RuleID'), read('File'), read('Commit'), read('Fingerprint')]
		if (rule === '' || file === '') {
			return []
		}
		const todo =
			commit === ''
				? 'Take it out, and read it from the environment through src/env.ts.'
				: 'Replace it at its provider. Deleting the line is not enough, because it stays in the history.'
		return [
			{
				rule: `secrets/${rule}`,
				file,
				line: Number(read('Line')),
				message:
					commit === '' ? 'This looks like a secret.' : `Commit ${commit.slice(0, 9)} has a secret here.`,
				fix: `${todo} A false alarm? Add ${fingerprint} to .gitleaksignore, with a comment that says why.`,
			},
		]
	})

function matchLines(output: string, pattern: RegExp, toFinding: (match: RegExpExecArray) => Finding | null): Finding[] {
	return output.split('\n').flatMap(line => {
		const match = pattern.exec(line)
		const finding = match === null ? null : toFinding(match)
		return finding === null ? [] : [finding]
	})
}

function decodeGithub(text: string): string {
	return text.replaceAll('%0A', ' ').replaceAll('%25', '%').replaceAll(/\s+/g, ' ').trim()
}

/** Only the functions over the CRAP limit: the other findings of fallow health are the fallow check's to report. */
export const parseCrap: Parser = (output, root) => parseFallow(output, root).flatMap(toCrap)

function toCrap({ file, line, message }: Finding): Finding[] {
	if (!OVER_CRAP.test(message)) {
		return []
	}
	const [, name = 'This function', score = '?'] = DETAIL.exec(message) ?? []
	return [
		{
			rule: 'coverage/crap',
			file,
			line,
			message: `${name} is complex for how little of it the tests run (CRAP ${score}, measured).`,
			fix: 'Test the branches that no test runs yet, through the public way in, or split it into simpler functions.',
		},
	]
}
