#!/usr/bin/env node
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'

import { z } from 'zod'

import { generated } from './checks/generated/generated.ts'
import { layers } from './checks/layers/layers.ts'
import { setup } from './checks/setup/setup.ts'
import { structure } from './checks/structure/structure.ts'
import { describeTests } from './checks/testFacts/describeTests.ts'
import { survivorFacts } from './checks/testFacts/survivorFacts.ts'
import { listTests, testFacts } from './checks/testFacts/testFacts.ts'
import { countVerdicts } from './checks/testFacts/verdicts.ts'
import { verify } from './checks/verify/verify.ts'
import { visual } from './checks/visual/visual.ts'
import { init } from './commands/init.ts'
import { newDomain } from './commands/newDomain.ts'
import { ConfigError } from './lib/config.ts'
import type { CheckResult } from './lib/findings.ts'
import type { Project } from './lib/project.ts'
import { loadProject } from './lib/project.ts'
import { describe, isFailure } from './lib/report.ts'

const HELP = `archkit <command>

  verify [--fast] [--json] [--ci]   Run every check. --fast leaves out tests, browsers and mutation
  setup | structure | layers        Run one check [--json]
  generated                         Regenerate files and compare
  test-facts [--fast]               Every test, and where to look in a review. --fast leaves out mutation
  test-verdicts                     Add up a review: one "<verdict> <file>:<line>" per line on stdin
  init <backend|frontend|monorepo>  Start a project here [--name] [--runtime node|workers]
  new-domain <name>                 Create a working domain
  visual [--update]                 Compare screenshots, or accept the new ones
`

const initArguments = z.object({
	kind: z.enum(['backend', 'frontend', 'monorepo']),
	runtime: z.enum(['node', 'workers']),
})

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		fast: { type: 'boolean', default: false },
		json: { type: 'boolean', default: false },
		ci: { type: 'boolean', default: process.env['CI'] === 'true' },
		update: { type: 'boolean', default: false },
		name: { type: 'string', default: path.basename(process.cwd()) },
		runtime: { type: 'string', default: 'node' },
		help: { type: 'boolean', short: 'h', default: false },
	},
})

const SINGLE_CHECKS: Readonly<Record<string, (project: Project) => CheckResult>> = {
	setup,
	structure,
	layers,
	generated,
	visual: project => visual(project, values.update ? 'update' : 'compare'),
}

function start(kind: string | undefined): number {
	const parsed = initArguments.safeParse({ kind, runtime: values.runtime })
	if (!parsed.success) return refuse(z.prettifyError(parsed.error))
	const result = init({ root: process.cwd(), name: values.name, ...parsed.data })
	if (result.status === 'refused') return refuse(result.reason)
	console.log(
		`Created ${result.files} files. Next: git init, yarn install, yarn archkit new-domain <name>, yarn verify`,
	)
	return 0
}

function addDomain(domain: string | undefined): number {
	const result = newDomain(loadProject(process.cwd()), domain ?? '')
	if (result.status === 'refused') return refuse(result.reason)
	console.log([...result.files, ...result.warnings.map(text => `Warning: ${text}`)].join('\n'))
	return 0
}

function refuse(reason: string): number {
	console.error(reason)
	return 2
}

const COMMANDS: Readonly<Record<string, (argument: string | undefined) => number>> = {
	help,
	init: start,
	'new-domain': addDomain,
	verify: verifyAll,
	'test-facts': factsAboutTests,
	'test-verdicts': addUpVerdicts,
}

function main([command = 'help', argument]: readonly string[]): number {
	const named = COMMANDS[values.help ? 'help' : command]
	if (named !== undefined) return named(argument)
	const check = SINGLE_CHECKS[command]
	if (check === undefined) return refuse(`Unknown command "${command}".\n\n${HELP}`)
	const result = check(loadProject(process.cwd()))
	console.log(values.json ? JSON.stringify(result, null, '\t') : describe(result))
	return isFailure(result, strictness()) ? 1 : 0
}

function help(): number {
	console.log(HELP)
	return 0
}

/** Prints what is known at once, because the last part takes minutes. */
function factsAboutTests(): number {
	const project = loadProject(process.cwd())
	if (project.config.kind === 'monorepo') return refuse('Run this inside one app or package.')
	const facts = testFacts(project)
	console.log(describeTests(listTests(project), facts))
	console.log(describe(facts))
	if (values.fast) return 0
	console.log('Now breaking the code in small ways to see what the tests notice. This takes minutes.')
	console.log(describe(survivorFacts(project.root)))
	return 0
}

function addUpVerdicts(): number {
	const result = countVerdicts(readFileSync(0, 'utf8'), listTests(loadProject(process.cwd())))
	if (result.status === 'incomplete') return refuse(result.problems.join('\n'))
	console.log(result.summary)
	return 0
}

function verifyAll(): number {
	const reports = verify(process.cwd(), values.fast ? 'fast' : 'full', (project, result) => {
		if (!values.json) console.log(`${project}${describe(result)}`)
	})
	if (values.json) console.log(JSON.stringify(reports, null, '\t'))
	return reports.some(({ results }) => results.some(result => isFailure(result, strictness()))) ? 1 : 0
}

function strictness(): 'ci' | 'local' {
	return values.ci ? 'ci' : 'local'
}

try {
	process.exitCode = main(positionals)
} catch (error) {
	if (!(error instanceof ConfigError)) throw error
	console.error(error.message)
	process.exitCode = 2
}
