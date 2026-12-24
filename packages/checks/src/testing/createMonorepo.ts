import { mkdirSync, symlinkSync } from 'node:fs'
import path from 'node:path'

import { createFolder } from './createProject.ts'

/** A monorepo with these files. Yarn links each workspace into node_modules, under its name: here @demo/<folder>. */
export function createMonorepo(folders: readonly string[], files: Readonly<Record<string, string>>): string {
	const root = createFolder({ 'archkit.json': '{"kind":"monorepo"}', ...files })
	mkdirSync(path.join(root, 'node_modules/@demo'), { recursive: true })
	for (const folder of folders) {
		symlinkSync(path.join(root, folder), path.join(root, 'node_modules/@demo', path.basename(folder)))
	}
	return root
}
