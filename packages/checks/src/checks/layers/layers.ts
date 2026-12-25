import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { parseFile } from '../../lib/ast.ts'
import { placeOf } from '../../lib/config.ts'
import { skipped, toResult } from '../../lib/findings.ts'
import { parseJsonc } from '../../lib/parseJson.ts'
import { isGenerated, isTestFile, sourceFiles } from '../../lib/project.ts'
import { entryPoints } from '../../lib/publicFiles.ts'
import { foldersFor } from '../structure/folders.ts'
import type { CheckResult, Finding } from '../../lib/findings.ts'
import type { Project } from '../../lib/project.ts'

import { browserCode, checkBrowserCode, placeInApp } from './browserCode.ts'
import { checkCode } from './codeRules.ts'
import { createFolderIndexCheck } from './folderIndexRule.ts'
import { checkImport } from './importRules.ts'
import { checkNodeModules } from './libraryRules.ts'
import { loadedFiles } from './loadedFiles.ts'
import { createLeavingCheck } from './otherApps.ts'
import { createResolver } from './resolve.ts'
import { storyCode } from './storyCode.ts'
import { checkTestOnlyFields } from './testOnlyFields.ts'
import { checkTestOnlyFiles, entriesOf } from './testOnlyFiles.ts'
import { checkTestOnlyOptions } from './testOnlyOptions.ts'
import { checkTypes } from './typeRules.ts'
import type { Imports } from './testOnlyFiles.ts'

const CHECK = 'layers'

/** For an app, whose files are not for others. */
const NO_ENTRIES = { published: new Set<string>(), scripts: new Set<string>() }

export function layers(project: Project): CheckResult {
	const { config } = project
	if (config.kind === 'monorepo') {
		return skipped(CHECK, 'notApplicable', 'Checked in each workspace')
	}
	const { kind } = config
	const entries = kind === 'library' ? entryPoints(project.root) : NO_ENTRIES
	if (entries === null) {
		return skipped(CHECK, 'toolMissing', "fallow can't list what this library makes public. Run: yarn fallow list")
	}
	const { published } = entries
	const resolve = createResolver(project.root)
	const inStories = storyCode(project, resolve)
	const inBrowser = kind === 'waku' ? browserCode(project, resolve) : null
	const checkLeaving = createLeavingCheck(
		project.root,
		file => (inBrowser === null ? placeOf(config) : placeInApp(file, inBrowser)),
		inStories,
	)
	// What a generator writes into an index.ts is not the team's choice, so it keeps nobody out.
	const written = project.files.filter(file => !isGenerated(config, file))
	const checkFolderIndex = createFolderIndexCheck(written, { units: foldersFor(kind).units, published })
	const files = sourceFiles(project)
	const production = files.filter(file => !isTestFile(file))
	const findings = files.flatMap(file => {
		const parsed = parseFile(project.root, file)
		const edges = parsed.imports.flatMap(imported => {
			const target = resolve(file, imported.specifier)
			return target === null ? [] : [{ kind, file, target, imported }]
		})
		const inside = edges.flatMap(checkFolderIndex)
		// Tests may reach any layer, but not the inside of a folder that isn't theirs.
		return isTestFile(file)
			? inside
			: [
					...edges.flatMap(checkImport),
					...inside,
					...checkLeaving(parsed),
					...checkCode(parsed, kind),
					...(kind === 'library' ? checkNodeModules(parsed, { runsIn: config.runsIn, inStories }) : []),
				]
	})
	return toResult(CHECK, [
		...findings,
		...(inBrowser === null ? [] : checkBrowserCode(project, resolve, inBrowser)),
		// Contracts are used by the apps beside them.
		...(kind === 'contracts' ? [] : checkTestOnly(project, resolve, entries)),
		...checkTypes(project.root, production, config),
	])
}

function checkTestOnly(
	project: Project,
	resolve: ReturnType<typeof createResolver>,
	{ published, scripts }: NonNullable<ReturnType<typeof entryPoints>>,
): Finding[] {
	const { root, config } = project
	const users = usersOf(project)
	return [
		...checkTestOnlyFiles(importsOf(project, resolve), [...fallowEntries(root), ...published, ...scripts]),
		...(config.kind === 'library' ? [] : checkTestOnlyFields(root, users)),
		...checkTestOnlyOptions(root, users, published),
	].filter(({ file }) => !isGenerated(config, file))
}

/** All code that can use the code in src: also what is generated, and the configs and scripts around it. */
function usersOf({ files }: Project): string[] {
	return files.filter(file => /\.[cm]?[jt]sx?$/.test(file))
}

function importsOf(project: Project, resolve: ReturnType<typeof createResolver>): Imports {
	return new Map(
		usersOf(project).map(file => {
			const parsed = parseFile(project.root, file)
			const imported = parsed.imports.flatMap(({ specifier }) => resolve(file, specifier) ?? [])
			return [file, [...imported, ...loadedFiles(parsed, project.files)]]
		}),
	)
}

function fallowEntries(root: string): readonly string[] {
	const file = path.join(root, '.fallowrc.json')
	return existsSync(file) ? entriesOf(parseJsonc(readFileSync(file, 'utf8'))) : []
}
