import type { Project } from '../lib/project.ts'

import { LIBRARY } from './createProject.ts'
import { createTypedProject } from './createTypedProject.ts'

const MANIFEST = { name: 'demo', type: 'module', exports: { '.': './src/index.ts', './price': './src/price/index.ts' } }

/** A library with two public files. */
export function createLibrary(files: Readonly<Record<string, string>>, config: object = LIBRARY): Project {
	return createTypedProject(config, { 'package.json': JSON.stringify(MANIFEST), ...files })
}
