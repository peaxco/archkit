import { readFileSync } from 'node:fs'
import path from 'node:path'

import { z } from 'zod'

import { parseJsonc } from '../../lib/parseJson.ts'
import { filesOfGit } from '../../lib/project.ts'
import { repoRoot } from '../../lib/workspace.ts'
import type { Finding } from '../../lib/findings.ts'
import type { Project } from '../../lib/project.ts'

/** An app that is deployed as two Workers has two of them. */
const WRANGLER = /^wrangler[^/]*\.jsonc?$/

const consumerSchema = z.looseObject({ queue: z.string(), dead_letter_queue: z.string().default('') })
const workerSchema = z.looseObject({
	queues: z.looseObject({ consumers: z.array(consumerSchema).default([]) }).optional(),
})
const wranglerSchema = workerSchema.extend({ env: z.record(z.string(), workerSchema).default({}) })

type Consumer = {
	readonly file: string
	/** The name of an environment, which takes over no queues from the top of the file. */
	readonly environment: string | null
	readonly queue: string
	/** The queue that gets what keeps failing, or an empty text. */
	readonly second: string
}

/**
 * Cloudflare deletes a message for good once its tries are used up, unless the queue names a second one that gets it. The
 * second one needs no third.
 */
export function checkQueues({ root, config, files }: Project): Finding[] {
	if (!('runtime' in config) || config.runtime !== 'cloudflare') {
		return []
	}
	// In a folder of its own, such a file can be an example.
	const consumers = consumersOf(
		root,
		files.filter(file => !file.includes('/')),
	)
	const isOwnSecond = ({ queue, second }: Consumer) => second === queue
	const without = consumers.filter(consumer => consumer.second === '' || isOwnSecond(consumer))
	if (without.length === 0) {
		return []
	}
	// Another app of a monorepo can be the one that sends its failed messages here.
	const top = repoRoot(root)
	const everywhere = [...consumers, ...consumersOf(top, filesOfGit(top))]
	const seconds = new Set(everywhere.filter(consumer => !isOwnSecond(consumer)).map(({ second }) => second))
	return without
		.filter(consumer => isOwnSecond(consumer) || !seconds.has(consumer.queue))
		.map(consumer => ({
			rule: 'setup/queue-without-dead-letters',
			file: consumer.file,
			line: 1,
			message: `${nameOf(consumer)} ${isOwnSecond(consumer) ? OWN_SECOND : NO_SECOND}`,
			fix: `Set "dead_letter_queue": "${consumer.queue}-failed" for this consumer, and add a consumer for ${consumer.queue}-failed that logs an error.`,
		}))
}

const NO_SECOND = 'has no dead_letter_queue, so a message that keeps failing is deleted and nobody hears about it.'
const OWN_SECOND = 'is its own dead_letter_queue, so a message that keeps failing goes nowhere else.'

function nameOf({ queue, environment }: Consumer): string {
	return `The queue "${queue}"${environment === null ? '' : ` in env.${environment}`}`
}

/** What reads a queue. None in a file that isn't valid: Wrangler says what is wrong with it. */
function consumersOf(root: string, files: readonly string[]): Consumer[] {
	return files
		.filter(file => WRANGLER.test(path.basename(file)))
		.flatMap(file => {
			const parsed = wranglerSchema.safeParse(parseJsonc(readFileSync(path.join(root, file), 'utf8')))
			if (!parsed.success) {
				return []
			}
			const environments = Object.entries(parsed.data.env)
			return [[null, parsed.data] as const, ...environments].flatMap(([environment, { queues }]) =>
				(queues?.consumers ?? []).map(({ queue, dead_letter_queue: second }) => ({
					file,
					environment,
					queue,
					second,
				})),
			)
		})
}
