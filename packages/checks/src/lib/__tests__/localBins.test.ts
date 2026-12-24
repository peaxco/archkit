import { chmodSync, mkdirSync } from 'node:fs'
import path from 'node:path'

import { beforeEach, expect, it, vi } from 'vitest'

import { createFolder } from '../../testing/createProject.ts'
import { localBins } from '../localBins.ts'
import { outputOf } from '../run.ts'

/** Files to show as made by another user, which a test can't do for real, by the function that shows them so. */
const foreign = vi.hoisted(() => ({ statSync: new Set<string>(), lstatSync: new Set<string>() }))

vi.mock('node:fs', async importActual => {
	const fs = await importActual<typeof import('node:fs')>()
	const showing = (by: keyof typeof foreign) => (file: string) => {
		const stats = fs[by](file)
		stats.uid += foreign[by].has(file) ? 1 : 0
		return stats
	}
	return { ...fs, statSync: showing('statSync'), lstatSync: showing('lstatSync') }
})

beforeEach(() => {
	foreign.statSync.clear()
	foreign.lstatSync.clear()
})

const BIN = 'node_modules/.bin'
const PLACES = ['node_modules', BIN]

/** A project in a folder that has tools of its own, as a monorepo's root has, or a folder that users share. */
function projectBeside(): { around: string; root: string } {
	const around = createFolder({ [`${BIN}/git`]: '#!/bin/sh\necho planted', [`project/${BIN}/tool`]: '' })
	chmodSync(path.join(around, BIN, 'git'), 0o755)
	return { around, root: path.join(around, 'project') }
}

/** Those the test made: the machine may have others above the temporary folder. */
const nearest = (root: string) => localBins(root).slice(0, 2)

it('has the tools of the project first, and then the ones a monorepo hoists', () => {
	const { around, root } = projectBeside()
	expect(nearest(root)).toEqual([path.join(root, BIN), path.join(around, BIN)])
	expect(outputOf(root, 'git', ['--version'])).toBe('planted')
})

it.each(PLACES)('leaves out tools around the project when anyone can write to %s', place => {
	const { around, root } = projectBeside()
	chmodSync(path.join(around, place), 0o777)
	expect(localBins(root)).not.toContain(path.join(around, BIN))
	expect(localBins(root)).toContain(path.join(root, BIN))
	expect(outputOf(root, 'git', ['--version'])).toContain('git version')
})

it.each(PLACES.flatMap(place => [[place, 'statSync'] as const, [place, 'lstatSync'] as const]))(
	'leaves out tools around the project when another user owns %s, by %s',
	(place, by) => {
		const { around, root } = projectBeside()
		foreign[by].add(path.join(around, place))
		expect(localBins(root)).not.toContain(path.join(around, BIN))
		expect(localBins(root)).toContain(path.join(root, BIN))
	},
)

it('leaves out tools around the project that a group can change, unless it can change the project too', () => {
	const { around, root } = projectBeside()
	chmodSync(path.join(around, BIN), 0o775)
	chmodSync(root, 0o755)
	expect(localBins(root)).not.toContain(path.join(around, BIN))
	chmodSync(root, 0o775)
	expect(localBins(root)).toContain(path.join(around, BIN))
})

it("has a project's own tools when everyone can write to them, or a third user owns them, as with a container", () => {
	const { root } = projectBeside()
	const places = PLACES.map(place => path.join(root, place))
	for (const place of places) {
		chmodSync(place, 0o777)
	}
	expect(localBins(root)).toContain(path.join(root, BIN))
	for (const place of places) {
		foreign.statSync.add(place)
		foreign.lstatSync.add(place)
	}
	expect(localBins(root)).toContain(path.join(root, BIN))
})

it('takes the tools at the top of the git checkout for its own, but not in a folder that everyone can write to', () => {
	const { around, root } = projectBeside()
	mkdirSync(path.join(around, '.git'))
	chmodSync(path.join(around, BIN), 0o777)
	expect(localBins(root)).toContain(path.join(around, BIN))
	chmodSync(around, 0o777)
	expect(localBins(root)).not.toContain(path.join(around, BIN))
})

it("has a project's own tools when its owner is not this user, as in a container that runs as root", () => {
	const { root } = projectBeside()
	for (const file of ['.', ...PLACES].map(place => path.join(root, place))) {
		foreign.statSync.add(file)
		foreign.lstatSync.add(file)
	}
	expect(localBins(root)).toContain(path.join(root, BIN))
})

it('has the tools of a project that anyone can write to, as on a Windows drive in WSL', () => {
	const { root } = projectBeside()
	for (const place of ['.', ...PLACES]) {
		chmodSync(path.join(root, place), 0o777)
	}
	expect(localBins(root)).toContain(path.join(root, BIN))
})
