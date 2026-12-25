import { spawnSync } from 'node:child_process'
import { rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

import { expect, it } from 'vitest'
import { z } from 'zod'

import { readOwnJson } from '../../lib/ownFiles.ts'
import { createFolder } from '../../testing/createProject.ts'
import { layoutFrom } from '../../testing/layoutFrom.ts'
import { init } from '../init.ts'

const BIOME = createRequire(import.meta.url).resolve('@biomejs/biome/bin/biome')

/** The base config without what needs an installed project: plugins live in node_modules, vcs needs git. */
function formattingOnly(): string {
	const {
		plugins: _plugins,
		vcs: _vcs,
		...config
	} = z.record(z.string(), z.unknown()).parse(readOwnJson('configs/biome.base.json'))
	return JSON.stringify({ ...config, root: true })
}

/**
 * archkit's own Biome skips the templates, and placeholders sort and wrap differently from the names that replace them,
 * so the files are checked as init writes them.
 */
it.each([
	'--backend',
	'--backend --database',
	'--backend --runtime cloudflare',
	'--backend --runtime cloudflare --database',
	'--backend --runtime vercel',
	'--backend --runtime vercel --database',
	'--frontend',
	'--waku',
	'--waku --database',
	'--monorepo --backend --frontend --database',
	'--monorepo --backend --runtime vercel',
	'--monorepo --frontend',
	'--library --runs-in anywhere',
	'--library --runs-in browser',
])('init %s is formatted, with its imports sorted', command => {
	const root = createFolder({})
	expect(init({ root, name: 'demo', layout: layoutFrom(command) })).toMatchObject({ status: 'created' })
	// Its own biome.json extends the installed package, which isn't here.
	rmSync(path.join(root, 'biome.json'))
	const config = createFolder({ 'biome.json': formattingOnly() })
	const args = [BIOME, 'check', '--linter-enabled=false', `--config-path=${config}`, '.']
	const { status, stdout, stderr } = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8' })
	expect(status, `${stdout}${stderr}`).toBe(0)
})
