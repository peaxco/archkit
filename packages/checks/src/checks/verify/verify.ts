import path from 'node:path'

import type { CheckResult } from '../../lib/findings.ts'
import type { Project } from '../../lib/project.ts'
import { loadProject } from '../../lib/project.ts'
import { checkedWorkspaces } from '../../lib/workspace.ts'
import { generated } from '../generated/generated.ts'
import { layers } from '../layers/layers.ts'
import { setup } from '../setup/setup.ts'
import { structure } from '../structure/structure.ts'
import { TOOLS } from '../tools/catalog.ts'
import { appliesTo, runTool } from '../tools/runTool.ts'
import { unsafeMigrations } from '../tools/squawk.ts'
import { visual } from '../visual/visual.ts'

type Stage = 'fast' | 'full'

type ProjectReport = { readonly project: string; readonly results: readonly CheckResult[] }

type Check = (project: Project) => CheckResult

const OWN_FAST: readonly Check[] = [setup, structure, layers]
const OWN_FULL: readonly Check[] = [unsafeMigrations, generated, project => visual(project, 'compare')]

/** Cheap checks run first. onResult is called as each one finishes. */
export function verify(
	root: string,
	stage: Stage,
	onResult: (project: string, result: CheckResult) => void,
): ProjectReport[] {
	return ['.', ...checkedWorkspaces(loadProject(root))].map(name => {
		const project = loadProject(path.join(root, name))
		const results = checksFor(project, stage).map(check => {
			const result = check(project)
			onResult(name, result)
			return result
		})
		return { project: name, results }
	})
}

function checksFor(project: Project, stage: Stage): Check[] {
	const tools = TOOLS.filter(tool => appliesTo(tool, project))
	const toChecks = (wanted: Stage) =>
		tools.filter(tool => tool.stage === wanted).map(tool => (target: Project) => runTool(tool, target))
	const fast = [...OWN_FAST, ...toChecks('fast')]
	return stage === 'fast' ? fast : [...fast, ...toChecks('full'), ...OWN_FULL]
}
