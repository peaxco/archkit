import path from 'node:path'

import { expect, it } from 'vitest'

import { loadProject } from '../../../lib/project.ts'
import { createProject, WAKU } from '../../../testing/createProject.ts'
import { createRepository } from '../../../testing/createRepository.ts'
import { checkQueues } from '../queues.ts'
import type { Project } from '../../../lib/project.ts'

const CLOUDFLARE = { kind: 'backend', runtime: 'cloudflare', database: false }
const FILE = 'wrangler.jsonc'

const reported = (project: Project) => checkQueues(project).map(({ file, message }) => `${file}: ${message}`)
const check = (files: Readonly<Record<string, string>>, config: object = CLOUDFLARE) =>
	reported(createProject(config, files))
const queues = (...consumers: readonly object[]) => ({ queues: { consumers } })
const consumers = (...list: readonly object[]) => JSON.stringify(queues(...list))

const LOST = consumers({ queue: 'work' })
const KEPT = consumers({ queue: 'work', dead_letter_queue: 'work-failed' })
const NO_SECOND = 'has no dead_letter_queue, so a message that keeps failing is deleted and nobody hears about it.'

it('reports a queue that has no second one', () => {
	expect(checkQueues(createProject(CLOUDFLARE, { [FILE]: LOST }))).toEqual([
		{
			rule: 'setup/queue-without-dead-letters',
			file: FILE,
			line: 1,
			message: `The queue "work" ${NO_SECOND}`,
			fix: 'Set "dead_letter_queue": "work-failed" for this consumer, and add a consumer for work-failed that logs an error.',
		},
	])
	expect(check({ [FILE]: LOST }, WAKU)).toHaveLength(1)
	expect(check({ [FILE]: consumers({ queue: 'work', dead_letter_queue: '' }) })).toHaveLength(1)
})

it('reads each Worker of the app, and comments', () => {
	const jobs = `{\n\t// Sends emails.\n\t"queues": { "consumers": [{ "queue": "mail", /* soon */ }], },\n}`
	expect(check({ [FILE]: KEPT, 'wrangler.jobs.jsonc': jobs, 'wrangler.old.json': LOST })).toEqual([
		`wrangler.jobs.jsonc: The queue "mail" ${NO_SECOND}`,
		`wrangler.old.json: The queue "work" ${NO_SECOND}`,
	])
})

it('looks at each environment by itself, because none takes over the queues of the top', () => {
	const worker = {
		...queues({ queue: 'work', dead_letter_queue: 'work-failed' }),
		env: { production: queues({ queue: 'live' }), staging: {} },
	}
	expect(check({ [FILE]: JSON.stringify(worker) })).toEqual([
		`${FILE}: The queue "live" in env.production ${NO_SECOND}`,
	])
})

it('reports a queue that is its own second one', () => {
	expect(check({ [FILE]: consumers({ queue: 'work', dead_letter_queue: 'work' }) })).toEqual([
		`${FILE}: The queue "work" is its own dead_letter_queue, so a message that keeps failing goes nowhere else.`,
	])
})

it.each([
	['a queue with a second one', { [FILE]: KEPT }],
	[
		'the second one, which needs no third',
		{ [FILE]: consumers({ queue: 'work', dead_letter_queue: 'work-failed' }, { queue: 'work-failed' }) },
	],
	[
		'a second one that another Worker reads',
		{ [FILE]: KEPT, 'wrangler.b.jsonc': consumers({ queue: 'work-failed' }) },
	],
	['an app that only sends', { [FILE]: '{ "queues": { "producers": [{ "queue": "work", "binding": "WORK" }] } }' }],
	['an app without queues', { [FILE]: '{ "name": "api" }' }],
	['an app without the file', {}],
	['an example in another folder', { 'docs/wrangler.jsonc': LOST }],
	['a file that is not valid', { [FILE]: '{ "queues": ' }],
])('accepts %s', (_name, files) => {
	expect(check(files)).toEqual([])
})

it('accepts a second queue whose messages come from another app of the monorepo', () => {
	const { project } = createRepository(
		{ kind: 'monorepo' },
		{
			'apps/api/archkit.json': JSON.stringify(CLOUDFLARE),
			[`apps/api/${FILE}`]: KEPT,
			'apps/failed/archkit.json': JSON.stringify(CLOUDFLARE),
			[`apps/failed/${FILE}`]: consumers({ queue: 'work-failed' }, { queue: 'other' }),
		},
	)
	const failed = loadProject(path.join(project.root, 'apps/failed'))
	expect(reported(failed)).toEqual([`${FILE}: The queue "other" ${NO_SECOND}`])
})

it('leaves other runtimes alone', () => {
	expect(check({ [FILE]: LOST }, { ...CLOUDFLARE, runtime: 'node' })).toEqual([])
	expect(check({ [FILE]: LOST }, { kind: 'frontend' })).toEqual([])
})
