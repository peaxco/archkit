import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { expect, it } from 'vitest'

import { createFolder } from '../../testing/createProject.ts'
import { layoutFrom } from '../../testing/layoutFrom.ts'
import { init } from '../init.ts'

function started(command: string) {
	const root = createFolder({})
	init({ root, name: 'demo', layout: layoutFrom(command) })
	const find = spawnSync('find', ['.', '-type', 'f'], { cwd: root, encoding: 'utf8' })
	const files = find.stdout.split('\n').map(file => file.slice(2))
	return { files, read: (file: string) => readFileSync(path.join(root, file), 'utf8') }
}

const DATABASE_FILES = ['drizzle.config.ts', 'src/db/connect.ts', 'src/db/db.ts', 'src/testing/createTestDb.ts']

it('takes what a backend has already, but not its entry', () => {
	const { files, read } = started('--waku')
	expect(files).toEqual(expect.arrayContaining(['src/waku.server.ts', 'src/router.ts', 'src/lib/errors/index.ts']))
	expect(files).not.toContain('src/server.ts')
	expect(files.filter(file => DATABASE_FILES.includes(file))).toEqual([])
	expect(files.filter(file => /\{\{(?!\s)/.test(file === '' ? '' : read(file)))).toEqual([])
	expect(JSON.parse(read('archkit.json'))).toEqual({ kind: 'waku', runtime: 'cloudflare', database: false })
})

it('adds a database only when asked', () => {
	const { files, read } = started('--waku --database')
	expect(files).toEqual(expect.arrayContaining(DATABASE_FILES))
	expect(read('src/env.ts')).toContain('\tDATABASE_URL: z.url(),\n')
	expect(read('.env.test')).toMatch(/^DATABASE_URL=postgres:/)
	expect(JSON.parse(read('archkit.json'))).toMatchObject({ kind: 'waku', runtime: 'cloudflare', database: true })
})
