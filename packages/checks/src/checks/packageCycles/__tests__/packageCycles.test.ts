import { expect, it } from 'vitest'

import { BACKEND, createProject, summary } from '../../../testing/createProject.ts'
import { packageCycles } from '../packageCycles.ts'

type Uses = Readonly<Record<string, readonly string[]>>

const monorepo = (uses: Uses, field = 'dependencies', workspaces: readonly string[] = ['packages/*']) => {
	const packages = Object.entries(uses).map(([name, others]) => [
		`packages/${name}/package.json`,
		JSON.stringify({ name, [field]: Object.fromEntries(others.map(other => [other, 'workspace:*'])) }, null, '\t'),
	])
	const root = { 'package.json': JSON.stringify({ workspaces }), ...Object.fromEntries(packages) }
	return packageCycles(createProject({ kind: 'monorepo' }, root))
}

it('accepts packages that use each other in one direction', () => {
	expect(summary(monorepo({ a: ['b', 'c', 'zod'], b: ['c'], c: ['zod'] }))).toEqual(['passed'])
})

it('names the way round, at the line of the dependency', () => {
	const result = monorepo({ a: ['zod', 'b'], b: ['c'], c: ['a'], d: ['a'] })
	expect(summary(result)).toEqual(['packageCycles/cycle packages/a/package.json:5'])
	expect(result).toMatchObject({ findings: [{ message: 'These packages need each other: a → b → c → a.' }] })
})

it.each(['devDependencies', 'optionalDependencies', 'peerDependencies'])('counts %s too', field => {
	expect(summary(monorepo({ a: ['b'], b: ['a'] }, field))).toEqual(['packageCycles/cycle packages/a/package.json:4'])
})

it('reports two separate cycles, and one inside a larger knot once', () => {
	const result = monorepo({ a: ['b'], b: ['a', 'c'], c: ['b'], x: ['y'], y: ['x'], self: ['self'] })
	expect(summary(result)).toEqual([
		'packageCycles/cycle packages/a/package.json:4',
		'packageCycles/cycle packages/c/package.json:4',
		'packageCycles/cycle packages/self/package.json:4',
		'packageCycles/cycle packages/x/package.json:4',
	])
})

it('leaves out a folder that Yarn leaves out', () => {
	expect(summary(monorepo({ a: ['b'], b: ['a'] }, 'dependencies', ['packages/*', '!packages/b']))).toEqual(['passed'])
})

it('still finds a cycle through a package.json with something odd in it', () => {
	const files = {
		'package.json': '{ "workspaces": ["./packages/*"] }',
		'packages/a/package.json': '{ "name": "a", "dependencies": { "b": "workspace:*" } }',
		'packages/b/package.json': '{ "name": "b", "dependencies": { "a": 1 }, "peerDependencies": null }',
	}
	expect(summary(packageCycles(createProject({ kind: 'monorepo' }, files)))).toEqual([
		'packageCycles/cycle packages/a/package.json:1',
	])
})

it('leaves out a version from the registry, unless the workspace is needed too', () => {
	const cycles = (a: object) => {
		const files = {
			'package.json': '{ "workspaces": ["packages/*"] }',
			'packages/a/package.json': JSON.stringify({ name: 'a', ...a }),
			'packages/b/package.json': '{ "name": "b", "dependencies": { "a": "workspace:*" } }',
		}
		return summary(packageCycles(createProject({ kind: 'monorepo' }, files)))
	}
	const devDependencies = { a: 'npm:1.0.0', b: 'npm:^1.0.0' }
	expect(cycles({ devDependencies })).toEqual(['passed'])
	expect(cycles({ devDependencies, peerDependencies: { b: 'workspace:*' } })).toEqual([
		'packageCycles/cycle packages/a/package.json:1',
	])
})

it('has nothing to look at in a single app', () => {
	expect(summary(packageCycles(createProject(BACKEND, {})))).toEqual(['skipped'])
})
