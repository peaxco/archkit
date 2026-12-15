import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

import { z } from 'zod'
import type { CheckResult } from '../../lib/findings.ts'
import { skipped, toResult } from '../../lib/findings.ts'
import type { Project } from '../../lib/project.ts'
import { run } from '../../lib/run.ts'
import { runCommand } from '../tools/runTool.ts'
import { startBrowser } from './dockerBrowser.ts'

const CHECK = 'visual'

/**
 * Text and shadows render differently on macOS and Linux. Vitest runs here, but Chrome always runs in the same
 * Linux image, so a screenshot taken on a laptop equals the one taken in CI.
 */
export function visual(project: Project, mode: 'compare' | 'update'): CheckResult {
	if (!project.files.some(file => file.endsWith('.visual.test.tsx'))) {
		return skipped(CHECK, 'notApplicable', 'No visual tests')
	}
	const version = playwrightVersion(project.root)
	if (version === null)
		return skipped(CHECK, 'toolMissing', 'playwright is not installed. Run: yarn add -D playwright')
	const browser = startBrowser(project.root, version)
	if (browser.status === 'unavailable') return skipped(CHECK, 'toolMissing', browser.reason)
	if (browser.status === 'broken') {
		const fix = 'Run "docker ps" and try again.'
		return toResult(CHECK, [{ rule: 'visual/browser', file: '.', line: 1, message: browser.reason, fix }])
	}
	try {
		const update = mode === 'update' ? ['--update'] : []
		const args = ['run', '--project', 'visual', ...update]
		return runCommand(CHECK, project.root, 'env', [`ARCHKIT_BROWSER=${browser.endpoint}`, 'vitest', ...args], {
			parse: null,
			emptyRun: null,
			install: 'yarn install',
		})
	} finally {
		run(project.root, 'docker', ['rm', '--force', browser.container])
	}
}

/** The image must hold exactly the browser that the installed Playwright expects. */
function playwrightVersion(root: string): string | null {
	try {
		const file = createRequire(path.join(root, 'package.json')).resolve('playwright/package.json')
		return z.object({ version: z.string() }).parse(JSON.parse(readFileSync(file, 'utf8'))).version
	} catch {
		return null
	}
}
