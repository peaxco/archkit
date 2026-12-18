import path from 'node:path'

import { ConfigError } from '../../lib/config.ts'
import { crashed } from '../../lib/findings.ts'
import { loadProject } from '../../lib/project.ts'
import { checkedWorkspaces } from '../../lib/workspace.ts'
import { generated } from '../generated/generated.ts'
import { layers } from '../layers/layers.ts'
import { setup } from '../setup/setup.ts'
import { structure } from '../structure/structure.ts'
import { TOOLS } from '../tools/catalog.ts'
import { coverage } from '../tools/coverage.ts'
import { appliesTo, runTool } from '../tools/runTool.ts'
import { unsafeMigrations } from '../tools/squawk.ts'
import type { CheckResult } from '../../lib/findings.ts'
import type { Project } from '../../lib/project.ts'

type Stage = 'fast' | 'full'

type ProjectReport = { readonly project: string; readonly results: readonly CheckResult[] }

type Check = { readonly name: string; readonly run: (project: Project) => CheckResult }

const own = (run: (project: Project) => CheckResult): Check => ({ name: run.name, run })

const OWN_FAST: readonly Check[] = [own(setup), own(structure), own(layers)]
const OWN_FULL: readonly Check[] = [own(coverage), own(unsafeMigrations), own(generated)]

/** Cheap checks run first. onResult is called as each one finishes. */
export function verify(
	root: string,
	stage: Stage,
	onResult: (project: string, result: CheckResult) => void,
): ProjectReport[] {
	return ['.', ...checkedWorkspaces(loadProject(root))].map(name => {
		const project = loadProject(path.join(root, name))
		const results = checksFor(project, stage).map(check => {
			const result = runCheck(check, project)
			onResult(name, result)
			return result
		})
		return { project: name, results }
	})
}

/**
 * One check that throws must not take the report of every other check with it. A config that can't be read is the
 * project's to fix, not a bug, so it still stops verify with its own message.
 */
function runCheck(check: Check, project: Project): CheckResult {
	try {
		return check.run(project)
	} catch (error) {
		if (error instanceof ConfigError) {
			throw error
		}
		return crashed(check.name, error)
	}
}

function checksFor(project: Project, stage: Stage): Check[] {
	const tools = TOOLS.filter(tool => appliesTo(tool, project))
	const toChecks = (wanted: Stage) =>
		tools
			.filter(tool => tool.stage === wanted)
			.map(tool => ({ name: tool.check, run: (target: Project) => runTool(tool, target) }))
	const fast = [...OWN_FAST, ...toChecks('fast')]
	return stage === 'fast' ? fast : [...fast, ...toChecks('full'), ...OWN_FULL]
}
