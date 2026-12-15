import path from 'node:path'

import { z } from 'zod'

import type { Finding } from '../../lib/findings.ts'
import { readOwnJson } from '../../lib/ownFiles.ts'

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
	'health-score',
	'refactoring-target',
])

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

export const parseFallow: Parser = output =>
	matchLines(output, FALLOW_LINE, ([, rule = '', file = '', line, detail = '']) =>
		FALLOW_INFO.has(rule)
			? null
			: {
					rule: `fallow/${rule}`,
					file,
					line: Number(line ?? 1),
					message: detail === '' ? rule.replaceAll('-', ' ') : detail,
					fix: adviceFor(detail) ?? `Run "yarn fallow explain ${rule}" for how to fix it.`,
				},
	)

const bansSchema = z.object({ bannedDependencies: z.record(z.string(), z.object({ reason: z.string() })) })

/** This format names the banned package, but leaves out what we say about it in the shared config. */
function adviceFor(detail: string): string | null {
	const name = / banned by banned-dependencies\/(.+)$/.exec(detail)?.[1]
	if (name === undefined) return null
	const { bannedDependencies } = bansSchema.parse(readOwnJson('configs/fallow.base.json'))
	return bannedDependencies[name]?.reason ?? null
}

/** One block for each secret. The secret itself is hidden by --redact. Only one in the history names a commit. */
export const parseGitleaks: Parser = output =>
	output.split(/^Finding:/m).flatMap(block => {
		const read = (name: string) => new RegExp(`^${name}:\\s+(.+)$`, 'm').exec(block)?.[1] ?? ''
		const [rule, file, commit, fingerprint] = [read('RuleID'), read('File'), read('Commit'), read('Fingerprint')]
		if (rule === '' || file === '') return []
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
