import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { onTestFinished } from 'vitest'

import { loadProject } from '../lib/project.ts'
import type { CheckResult } from '../lib/findings.ts'
import type { Project } from '../lib/project.ts'

export const BACKEND = { kind: 'backend', runtime: 'node', database: false }
export const FRONTEND = { kind: 'frontend' }
export const WAKU = { kind: 'waku', runtime: 'cloudflare', database: false }
export const LIBRARY = { kind: 'library', runsIn: 'anywhere' }

/** Writes a small project to a temporary folder that is removed after the test. */
export function createFolder(files: Readonly<Record<string, string>>): string {
	const root = mkdtempSync(path.join(tmpdir(), 'archkit-'))
	onTestFinished(() => rmSync(root, { recursive: true, force: true }))
	for (const [file, content] of Object.entries(files)) {
		mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
		writeFileSync(path.join(root, file), content)
	}
	return root
}

export function createProject(config: object, files: Readonly<Record<string, string>>): Project {
	return loadProject(createFolder({ 'archkit.json': JSON.stringify(config), ...files }))
}

/** "rule file:line" for each finding, or the status when there are none. */
export function summary(result: CheckResult): string[] {
	if (result.status !== 'failed') {
		return [result.status]
	}
	return result.findings.map(({ rule, file, line }) => `${rule} ${file}:${line}`)
}
