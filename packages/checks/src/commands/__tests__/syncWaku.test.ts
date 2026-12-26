import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { expect, it } from 'vitest'

import { checkBiomeConfig } from '../../checks/setup/biomeConfig.ts'
import { createFolder } from '../../testing/createProject.ts'
import { changed, edit, read, run, setJson, started } from '../../testing/syncing.ts'
import { wakuFiles } from '../projectFiles.ts'
import { describeSync } from '../sync.ts'
import { writeFiles } from '../templates.ts'

const addApp = (root: string, database: boolean) => {
	writeFiles(root, wakuFiles({ database }, '@demo/site', 'apps/site'))
	return path.join(root, 'apps/site')
}

/** A monorepo of another make, whose first package has moved to archkit: a Waku app. */
const moving = (gitignore: string) => {
	const root = createFolder({
		'archkit.json': JSON.stringify({ kind: 'monorepo' }),
		'package.json': JSON.stringify({ name: 'shop', workspaces: ['apps/*'] }),
		'.gitignore': gitignore,
	})
	execFileSync('git', ['init', '-q'], { cwd: root })
	return { root, app: addApp(root, true) }
}

const IGNORES_ALL = 'dist/\n.fallow/\n.wrangler/\n.dev.vars*\napps/*/test-results/\napps/site/playwright-report/\n'

it('syncs one Waku app in its own folder, and writes nothing else in the repository', () => {
	const { root, app } = moving(IGNORES_ALL)
	const files = () =>
		readdirSync(root, { recursive: true })
			.map(String)
			.filter(file => !file.startsWith('.git/'))
			.sort()
	const before = files()
	expect(changed(app, { check: true, overwrite: true })).toEqual([])
	setJson(app, 'tsconfig.json', ['compilerOptions', 'strict'], false)
	setJson(app, '.fallowrc.json', ['mutation', 'minScore'], 10)
	setJson(app, 'package.json', ['name'], '@acme/shop-window')
	expect(changed(app).sort()).toEqual(['updated .fallowrc.json', 'updated tsconfig.json'])
	expect(changed(app)).toEqual([])
	expect(files()).toEqual(before)
	expect(JSON.parse(read(app, 'tsconfig.json')).compilerOptions.strict).toBe(true)
	expect(JSON.parse(read(app, '.fallowrc.json'))).toMatchObject({
		$schema: '../../node_modules/fallow/schema.json',
		mutation: { minScore: 70 },
	})
})

it("raises only archkit's tools in the app, as Waku and React are at the version of the whole monorepo", () => {
	const { app } = moving(IGNORES_ALL)
	const dependencies = { hono: '^4.12.0', react: '~19.2.0', waku: '1.0.0-rc.6', zod: '^4.4.3' }
	setJson(app, 'package.json', ['dependencies'], dependencies)
	setJson(app, 'package.json', ['devDependencies'], { typescript: '5.9.3', wrangler: '^4.0.0' })
	const result = run(app)
	expect(describeSync(result, { check: false, overwrite: false }).text).toContain(
		'Next: yarn install, then yarn run -T archkit verify',
	)
	expect(JSON.parse(read(app, 'package.json'))).toMatchObject({
		dependencies,
		devDependencies: { typescript: expect.stringMatching(/^\^7\./), wrangler: '^4.0.0' },
	})
})

it('ignores in the app what building and testing it leaves behind, as far as the repository does not', () => {
	const { app } = moving('dist/\n.dev.vars\napps/*/.wrangler/\n')
	expect(changed(app)).toEqual(['added .gitignore'])
	// The root's .dev.vars leaves out .dev.vars.production, which holds secrets too.
	expect(read(app, '.gitignore')).toBe('.fallow/\n.dev.vars*\ntest-results/\nplaywright-report/\n')
	expect(changed(app)).toEqual([])
	writeFileSync(path.join(app, '.gitignore'), 'notes/\n.fallow/\n.dev.vars*\ntest-results/\n')
	expect(changed(app)).toEqual(['updated .gitignore'])
	expect(read(app, '.gitignore')).toBe(
		'notes/\n.fallow/\n.dev.vars*\ntest-results/\n# Added by archkit sync\nplaywright-report/\n',
	)
})

it('says at the root of such a monorepo how to sync the app', () => {
	const { root } = moving(IGNORES_ALL)
	expect(changed(root)[0]).toContain('cd <folder> && yarn run -T archkit sync. Here: apps/site.')
})

it.each(['', ' --runtime cloudflare'])('syncs a Waku app from the root of a monorepo that init made%s', runtime => {
	const root = started(`--monorepo --backend${runtime}`)
	const app = addApp(root, true)
	const updates = changed(root)
	expect(updates).toEqual(
		expect.arrayContaining(['updated biome.json', 'updated .gitignore', 'updated .prettierignore']),
	)
	expect(updates.filter(line => line.includes('apps/'))).toEqual([])
	expect(existsSync(path.join(app, '.gitignore'))).toBe(false)
	expect(read(root, '.gitignore').match(/^\.wrangler\/$/gm)).toHaveLength(1)
	const biome = JSON.parse(read(root, 'biome.json'))
	expect(checkBiomeConfig(biome, [], file => read(root, file), ['backend', 'waku', 'database'])).toEqual([])
	expect(changed(root)).toEqual([])

	edit(app, 'tsconfig.json', text => text.replace('"strict": true', '"strict": false'))
	setJson(app, 'package.json', ['dependencies', 'hono'], '^4.12.0')
	expect(changed(root).sort()).toEqual(['updated apps/site/package.json', 'updated apps/site/tsconfig.json'])
	expect(JSON.parse(read(app, 'package.json')).dependencies.hono).toMatch(/^\^4\./)
})
