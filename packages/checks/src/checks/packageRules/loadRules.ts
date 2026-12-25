import path from 'node:path'

import { z } from 'zod'

import { CONFIG_FILE } from '../../lib/config.ts'
import { lineIndex } from '../../lib/lines.ts'
import { parseJson } from '../../lib/parseJson.ts'
import { packageFolder, RULES_FILE, rulePackages, textOf } from '../../lib/rulePackages.ts'
import { notReachable } from '../../utils/notReachable.ts'
import type { Finding } from '../../lib/findings.ts'
import type { Project } from '../../lib/project.ts'

import { exportsOf } from './exportsOf.ts'
import { isPartOf, readRules } from './rulesFile.ts'
import type { RulesFile, UseInstead } from './rulesFile.ts'

/** A rule with the package it comes from. */
export type PackageRule = UseInstead & { readonly from: string }

type Loaded = { readonly rules: readonly PackageRule[]; readonly findings: readonly Finding[] }

const dependencies = z.record(z.string(), z.unknown()).catch({})
const manifestSchema = z.looseObject({
	name: z.string().catch(''),
	dependencies,
	devDependencies: dependencies,
	optionalDependencies: dependencies,
	peerDependencies: dependencies,
})

/** The rules of every package in rulesFrom. One that can't be used is a finding, so no rule is left out without a word. */
export function loadRules(project: Project): Loaded {
	const loaded = rulePackages(project.config).map(name => loadPackage(project, name))
	const rules = loaded.flatMap(one => one.rules)
	return { rules, findings: [...loaded.flatMap(one => one.findings), ...conflicts(project, rules)] }
}

function loadPackage(project: Project, name: string): Loaded {
	const failed = (problem: Problem, message: string, fix: string): Loaded => ({
		rules: [],
		findings: [finding(project, name, { problem, message, fix })],
	})
	const undeclared = undeclaredProblem(project, name)
	if (undeclared !== null) {
		return failed('not-a-dependency', ...undeclared)
	}
	const folder = packageFolder(project.root, name)
	if (folder === null) {
		return failed('not-installed', `${name} is not installed, so its rules can't be read.`, 'Run yarn install.')
	}
	const file = readRules(folder, name)
	if (file.status !== 'read') {
		return failed(...unreadable(file, name))
	}
	const rules = file.rules.map(rule => ({ ...rule, from: name }))
	return { rules, findings: rules.flatMap(rule => checkReplacement(project, folder, rule)) }
}

/** Yarn puts packages of others in node_modules as well, and may stop doing so any day. */
function undeclaredProblem({ root }: Project, name: string): readonly [message: string, fix: string] | null {
	const manifest = manifestSchema.safeParse(parseJson(textOf(path.join(root, 'package.json')) ?? '')).data
	if (manifest?.name === name) {
		return ['This is the package itself, and its rules are for those who use it.', 'Remove it from "rulesFrom".']
	}
	const lists = [
		manifest?.dependencies,
		manifest?.devDependencies,
		manifest?.optionalDependencies,
		manifest?.peerDependencies,
	]
	return lists.some(list => list !== undefined && Object.hasOwn(list, name))
		? null
		: [`${name} is not a dependency in package.json.`, 'Add it to "dependencies", or remove it from "rulesFrom".']
}

function unreadable(
	file: Exclude<RulesFile, { status: 'read' }>,
	name: string,
): readonly [problem: Problem, message: string, fix: string] {
	switch (file.status) {
		case 'missing':
			return [
				'no-rules-file',
				`${name} has no ${RULES_FILE}.`,
				'Use a version of the package that has one, or remove it from "rulesFrom".',
			]
		case 'newer':
			return [
				'newer-rules',
				`The rules of ${name} have format ${file.version}, which this archkit doesn't know.`,
				'Upgrade it: yarn up @peax/archkit',
			]
		case 'invalid':
			return [
				'invalid-rules',
				`${RULES_FILE} of ${name} is not valid:\n${file.problem}`,
				'Correct it in the package. If it is right, it needs a newer archkit: yarn up @peax/archkit',
			]
		default:
			return notReachable(file)
	}
}

/** Following a rule must work. */
function checkReplacement(project: Project, folder: string, { id, from, use }: PackageRule): Finding[] {
	const exported = exportsOf(folder, use.entry)
	const isMissing = exported.status === 'missing'
	const gone = exported.status === 'read' ? use.names.filter(name => !exported.names.has(name)) : []
	if (gone.length === 0 && !isMissing) {
		return []
	}
	const message = isMissing
		? `The rule ${from}/${id} sends to ${use.entry}, and no file is found for it.`
		: `The rule ${from}/${id} sends to ${gone.join(', ')}, which ${use.entry} doesn't export by name.`
	const fix = isMissing
		? `Correct the rule or "exports" in the package. If they are right, build the package, or give the entry a "source" that names its file in src/.`
		: 'Correct the rule in the package, or export the name there.'
	return [finding(project, from, { problem: 'missing-export', message, fix })]
}

/** Two rules that can't both be followed: one refuses what the other sends to. */
function conflicts(project: Project, rules: readonly PackageRule[]): Finding[] {
	return rules.flatMap(({ id, from, use }) =>
		rules
			.filter(({ modules }) => modules.some(module => refuses(module, use)))
			.map(other =>
				finding(project, other.from, {
					problem: 'conflict',
					message: `The rule ${other.from}/${other.id} refuses ${use.entry}, and ${from}/${id} sends to it.`,
					fix: 'Correct one of the two in its package, or take the rules of only one of them.',
				}),
			),
	)
}

function refuses({ name, only }: UseInstead['modules'][number], use: UseInstead['use']): boolean {
	return isPartOf(use.entry, name) && (only === undefined || use.names.some(one => only.includes(one)))
}

/** What is wrong, as the end of the rule's name. */
type Problem =
	| 'conflict'
	| 'invalid-rules'
	| 'missing-export'
	| 'newer-rules'
	| 'no-rules-file'
	| 'not-a-dependency'
	| 'not-installed'

type Text = { readonly problem: Problem; readonly message: string; readonly fix: string }

/** At the line that names the package. */
function finding({ root }: Project, name: string, { problem, message, fix }: Text): Finding {
	const text = textOf(path.join(root, CONFIG_FILE)) ?? ''
	const line = lineIndex(text)(Math.max(text.indexOf(`"${name}"`), 0))
	return { rule: `packageRules/${problem}`, file: CONFIG_FILE, line, message, fix }
}
