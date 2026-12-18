import { execFile } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import path from 'node:path'
import { promisify } from 'node:util'

import { expect, it, onTestFinished } from 'vitest'

import { PACKAGE_ROOT } from '../../../lib/ownFiles.ts'

const OFFLINE = path.join(PACKAGE_ROOT, 'configs/offline.mjs')

/** In a process of its own: here, it would cut off the other tests. */
const runs = async (code: string) => {
	const { stdout } = await promisify(execFile)(process.execPath, [
		'--import',
		OFFLINE,
		'--input-type=module',
		'-e',
		code,
	])
	return stdout.trim()
}

it.each([
	['fetch', "fetch('https://example.com').catch(error => console.log(error.cause.message))"],
	[
		'a socket',
		"import { connect } from 'node:net'\nconnect(443, 'example.com').on('error', error => console.log(error.message))",
	],
	[
		'a request',
		"import { get } from 'node:http'\nget('http://example.com').on('error', error => console.log(error.message))",
	],
])('keeps %s off the network and says where it wanted to go', async (_name, code) => {
	expect(await runs(code)).toContain('this one wants example.com')
})

it.each(['127.0.0.1', 'localhost'])('still reaches %s', async host => {
	const server = createServer((_request, response) => response.end('here')).listen(0)
	onTestFinished(() => void server.close())
	await once(server, 'listening')
	const address = server.address()
	const port = typeof address === 'object' ? address?.port : address
	expect(await runs(`console.log(await (await fetch('http://${host}:${port}')).text())`)).toBe('here')
})
