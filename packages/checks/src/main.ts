import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'

import { describeTests } from './checks/testFacts/describeTests.ts'
import { survivorFacts } from './checks/testFacts/survivorFacts.ts'
import { listTests, testFacts } from './checks/testFacts/testFacts.ts'
import { countVerdicts } from './checks/testFacts/verdicts.ts'
import { CHECK_NAMES, FAST_CHECK_NAMES, verify } from './checks/verify/verify.ts'
import { INIT_OPTIONS, init, layoutOf } from './commands/init.ts'
import { copySkills, describeSkills } from './commands/skills.ts'
import { describeSync, sync } from './commands/sync.ts'
import { ConfigError } from './lib/config.ts'
import { fingerprint, passedAsIs, rememberPass } from './lib/lastPass.ts'
import { ownVersionNumber } from './lib/ownFiles.ts'
import { loadProject } from './lib/project.ts'
import { describe, isFailure, summarize } from './lib/report.ts'
import type { CheckResult } from './lib/findings.ts'

const HELP = `archkit <command>

  verify [--fast] [--json] [--ci]   Run every check. --fast leaves out tests, browsers and mutation
         [--only <check>,...]       Only these checks, fast or not
         [--if-changed]             With --fast: nothing to do when no file changed since they passed
  test-facts [--fast]               Every test, and where to look in a review. --fast leaves out mutation
  test-verdicts                     Add up a review: one "<verdict> <file>:<line>" per line on stdin
  init --backend|--frontend         Start a project here [--name]
       --library --runs-in anywhere|server|browser  A package for others. At the root of a
                                    monorepo, with --name, it is added as packages/<name>
       --monorepo --backend --frontend  A monorepo with contracts and one or both apps
       --runtime node|cloudflare|vercel --database  For a backend: where it runs, and Postgres
  sync [--check] [--overwrite]      Bring archkit's configs, plugins and versions up to this archkit.
                                    Inside a library of a monorepo, only the files of that library.
                                    --check only says what would change. --overwrite also replaces
                                    hooks and the workflow, which sync otherwise only compares
  skills [--check]                  Copy archkit's skills into .claude, for agents that load no plugins
`

/** A flag archkit doesn't know is a mistake in the command, so it exits with 2, not with the 1 of findings. */
function readArguments() {
	try {
		return parseArgs({ allowPositionals: true, options: OPTIONS })
	} catch (error) {
		if (error instanceof TypeError && 'code' in error && String(error.code).startsWith('ERR_PARSE_ARGS_')) {
			console.error(`${error.message}\n\n${HELP}`)
			process.exit(2)
		}
		throw error
	}
}

const OPTIONS = {
	fast: { type: 'boolean', default: false },
	json: { type: 'boolean', default: false },
	ci: { type: 'boolean', default: process.env['CI'] === 'true' },
	name: { type: 'string' },
	...INIT_OPTIONS,
	help: { type: 'boolean', short: 'h', default: false },
	check: { type: 'boolean', default: false },
	overwrite: { type: 'boolean', default: false },
	only: { type: 'string' },
	'if-changed': { type: 'boolean', default: false },
} as const

const { values, positionals } = readArguments()

function start(kind: string | undefined): number {
	if (kind !== undefined) {
		return refuse(`init takes flags.\n\n${HELP}`)
	}
	const chosen = layoutOf(values)
	if (chosen.status === 'refused') {
		return refuse(chosen.reason)
	}
	const result = init({ root: process.cwd(), name: values.name, layout: chosen.layout })
	if (result.status === 'refused') {
		return refuse(result.reason)
	}
	console.log(
		result.addedTo === null
			? `Created ${result.files} files. Next: git init, yarn install, yarn verify`
			: `Created ${result.files} files in ${result.addedTo}. Next: yarn install, yarn verify`,
	)
	return 0
}

/** The tests belong to the apps, not to the root of a monorepo. */
function insideOneApp(command: string): string {
	return `Run this inside one app or package: cd <folder> && yarn run -T archkit ${command}`
}

function refuse(reason: string): number {
	console.error(reason)
	return 2
}

const COMMANDS: Readonly<Record<string, (argument: string | undefined) => number>> = {
	help,
	init: start,
	sync: syncProject,
	skills: skillsOfProject,
	verify: verifyAll,
	'test-facts': factsAboutTests,
	'test-verdicts': addUpVerdicts,
}

function main([command = 'help', argument]: readonly string[]): number {
	const named = COMMANDS[values.help ? 'help' : command]
	return named === undefined ? refuse(`Unknown command "${command}".\n\n${HELP}`) : named(argument)
}

function syncProject(): number {
	const options = { check: values.check, overwrite: values.overwrite }
	return print(describeSync(sync(process.cwd(), options), options))
}

function skillsOfProject(): number {
	const options = { check: values.check }
	return print(describeSkills(copySkills(process.cwd(), options), options))
}

/** Refusals go to stderr, everything else to stdout. */
function print({ text, exitCode }: { readonly text: string; readonly exitCode: number }): number {
	if (exitCode === 2) {
		console.error(text)
	} else {
		console.log(text)
	}
	return exitCode
}

function help(): number {
	console.log(HELP)
	return 0
}

/** Prints what is known at once, because the last part takes minutes. */
function factsAboutTests(): number {
	const project = loadProject(process.cwd())
	if (project.config.kind === 'monorepo') {
		return refuse(insideOneApp('test-facts'))
	}
	const facts = testFacts(project)
	console.log(describeTests(listTests(project), facts))
	console.log(describe(facts))
	if (values.fast) {
		return 0
	}
	console.log('Now breaking the code in small ways to see what the tests notice. This takes minutes.')
	console.log(describe(survivorFacts(project)))
	return 0
}

function addUpVerdicts(): number {
	const project = loadProject(process.cwd())
	if (project.config.kind === 'monorepo') {
		return refuse(insideOneApp('test-verdicts'))
	}
	const result = countVerdicts(readFileSync(0, 'utf8'), listTests(project))
	if (result.status === 'incomplete') {
		return refuse(result.problems.join('\n'))
	}
	console.log(result.summary)
	return 0
}

/** The shape of --json. A change that breaks readers of it raises the number. */
const JSON_SCHEMA_VERSION = 1

function verifyAll(): number {
	const options = verifyOptions()
	if (typeof options === 'string') {
		return refuse(options)
	}
	const { root, only, isWhole } = options
	if (values['if-changed'] && passedAsIs(root)) {
		console.log('Nothing changed since the fast checks last passed.')
		return 0
	}
	const before = isWhole ? fingerprint(root) : null
	const results = runAndReport(root, only)
	const passed = !results.some(result => isFailure(result, strictness()))
	if (isWhole) {
		// A full run that fails only in a slow check, such as mutation, still passed the fast checks.
		const fast = results.filter(result => FAST_CHECK_NAMES.has(result.check))
		rememberPass(root, before, !fast.some(result => isFailure(result, strictness())))
	}
	return results.some(result => result.status === 'crashed') ? CRASHED : Number(!passed)
}

/** The checks asked for, or why verify can't run as asked. */
function verifyOptions() {
	const only = new Set((values.only ?? '').split(',').filter(name => name !== ''))
	const unknown = [...only].filter(name => !CHECK_NAMES.includes(name))
	if (unknown.length > 0) {
		return `No check is called ${unknown.join(', ')}. The checks: ${CHECK_NAMES.join(', ')}`
	}
	// Only a whole local run says that the fast checks pass, and only that is what --if-changed asks.
	const isWhole = only.size === 0 && !values.ci
	if (values['if-changed'] && !(values.fast && isWhole)) {
		return '--if-changed goes with --fast, and not with --only or --ci.'
	}
	return { root: process.cwd(), only, isWhole }
}

/** Prints each result as it comes, then the sum of the run. With --json, all of it at the end. */
function runAndReport(root: string, only: ReadonlySet<string>): readonly CheckResult[] {
	const stage = values.fast ? 'fast' : 'full'
	const started = performance.now()
	const reports = verify(root, { stage, only }, (project, result) => {
		if (!values.json) {
			console.log(`${project}${describe(result, { durationMs: result.durationMs, strictness: strictness() })}`)
		}
	})
	const durationMs = Math.round(performance.now() - started)
	const results = reports.flatMap(report => report.results)
	if (values.json) {
		const archkit = ownVersionNumber()
		const report = { schemaVersion: JSON_SCHEMA_VERSION, archkit, stage, durationMs, projects: reports }
		console.log(JSON.stringify(report, null, '\t'))
	} else {
		console.log(summarize(results, strictness(), durationMs))
	}
	return results
}

function strictness(): 'ci' | 'local' {
	return values.ci ? 'ci' : 'local'
}

/** 1 is for findings and 2 for a project that can't be read. A crash is a bug in archkit, so it gets its own code. */
const CRASHED = 3

try {
	process.exitCode = main(positionals)
} catch (error) {
	if (error instanceof ConfigError) {
		console.error(error.message)
		process.exitCode = 2
	} else {
		console.error(error instanceof Error ? (error.stack ?? error.message) : String(error))
		console.error('This is a bug in archkit, not in the project. Report it with this output.')
		process.exitCode = CRASHED
	}
}
