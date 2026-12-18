import { readFileSync } from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'

import { describeTests } from './checks/testFacts/describeTests.ts'
import { survivorFacts } from './checks/testFacts/survivorFacts.ts'
import { listTests, testFacts } from './checks/testFacts/testFacts.ts'
import { countVerdicts } from './checks/testFacts/verdicts.ts'
import { verify } from './checks/verify/verify.ts'
import { INIT_OPTIONS, init, layoutOf } from './commands/init.ts'
import { copySkills, describeSkills } from './commands/skills.ts'
import { describeSync, sync } from './commands/sync.ts'
import { ConfigError } from './lib/config.ts'
import { loadProject } from './lib/project.ts'
import { describe, isFailure } from './lib/report.ts'

const HELP = `archkit <command>

  verify [--fast] [--json] [--ci]   Run every check. --fast leaves out tests, browsers and mutation
  test-facts [--fast]               Every test, and where to look in a review. --fast leaves out mutation
  test-verdicts                     Add up a review: one "<verdict> <file>:<line>" per line on stdin
  init --backend|--frontend         Start a project here [--name]
       --monorepo --backend --frontend  A monorepo with contracts and one or both apps
       --runtime node|cloudflare|vercel --database  For a backend: where it runs, and Postgres
  sync [--check] [--overwrite]      Bring archkit's configs, plugins and versions up to this archkit.
                                    --check only says what would change. --overwrite also replaces
                                    hooks and the workflow, which sync otherwise only compares
  skills [--check]                  Copy archkit's skills into .claude, for agents that load no plugins
`

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		fast: { type: 'boolean', default: false },
		json: { type: 'boolean', default: false },
		ci: { type: 'boolean', default: process.env['CI'] === 'true' },
		name: { type: 'string', default: path.basename(process.cwd()) },
		...INIT_OPTIONS,
		help: { type: 'boolean', short: 'h', default: false },
		check: { type: 'boolean', default: false },
		overwrite: { type: 'boolean', default: false },
	},
})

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
	console.log(`Created ${result.files} files. Next: git init, yarn install, yarn verify`)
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
	console.log(describe(survivorFacts(project.root)))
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

function verifyAll(): number {
	const reports = verify(process.cwd(), values.fast ? 'fast' : 'full', (project, result) => {
		if (!values.json) {
			console.log(`${project}${describe(result)}`)
		}
	})
	if (values.json) {
		console.log(JSON.stringify(reports, null, '\t'))
	}
	const results = reports.flatMap(report => report.results)
	if (results.some(result => result.status === 'crashed')) {
		return CRASHED
	}
	return results.some(result => isFailure(result, strictness())) ? 1 : 0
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
