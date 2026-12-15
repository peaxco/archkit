import { spawnSync } from 'node:child_process'
import { globSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

import { z } from 'zod'

/**
 * Compares screenshots, or accepts the new ones with --update. Text and shadows render differently on macOS and Linux:
 * Vitest runs here, but Chrome always runs in Playwright's Linux image, so a screenshot taken on a laptop equals the one
 * taken in CI. vitest.config.ts connects to it through VISUAL_BROWSER.
 */

const PORT_INSIDE = 3000
const SECONDS_TO_START = 60

const say = (text: string) => process.stdout.write(`${text}\n`)
const docker = (...args: string[]) => spawnSync('docker', args, { encoding: 'utf8' })

/** The image must hold exactly the browser that the installed Playwright expects. */
function playwrightVersion(): string | null {
	try {
		const file = createRequire(path.resolve('package.json')).resolve('playwright/package.json')
		return z.object({ version: z.string() }).parse(JSON.parse(readFileSync(file, 'utf8'))).version
	} catch {
		return null
	}
}

function startBrowser(): { container: string } | { problem: string } {
	const version = playwrightVersion()
	if (version === null) {
		return { problem: 'Playwright is not installed. Run: yarn add -D playwright' }
	}
	if (docker('info', '--format', '{{.ServerVersion}}').status !== 0) {
		return { problem: 'Docker is not running. Screenshots are compared only in Docker: start it and try again.' }
	}
	const started = docker(
		...['run', '--detach', '--rm', '--init', '--ipc=host', '--publish', `127.0.0.1::${PORT_INSIDE}`],
		`mcr.microsoft.com/playwright:v${version}-noble`,
		...['npx', '--yes', `playwright@${version}`, 'run-server', '--port', `${PORT_INSIDE}`, '--host', '0.0.0.0'],
	)
	return started.status === 0 ? { container: started.stdout.trim() } : { problem: started.stderr.trim() }
}

/** Where the browser server listens on this machine, or null while it is still starting. */
function addressNow(container: string): string | null {
	if (!docker('logs', container).stdout.includes('Listening on')) {
		return null
	}
	const port = docker('port', container, `${PORT_INSIDE}`)
	return port.status === 0 ? (port.stdout.split('\n')[0] ?? null) : null
}

async function addressOf(container: string): Promise<string | null> {
	for (let second = 0; second < SECONDS_TO_START; second++) {
		const address = addressNow(container)
		if (address !== null) {
			return address
		}
		await sleep(1000)
	}
	return null
}

async function runTests(container: string): Promise<number> {
	const address = await addressOf(container)
	if (address === null) {
		say(`The browser server did not start within ${SECONDS_TO_START} seconds.`)
		return 1
	}
	const update = process.argv.includes('--update') ? ['--update'] : []
	const vitest = ['yarn', 'vitest', 'run', '--project', 'visual', ...update]
	return spawnSync('env', [`VISUAL_BROWSER=ws://${address}/`, ...vitest], { stdio: 'inherit' }).status ?? 1
}

async function compare(): Promise<number> {
	if (globSync('src/**/__tests__/*.visual.test.tsx').length === 0) {
		say('No visual tests.')
		return 0
	}
	const browser = startBrowser()
	if ('problem' in browser) {
		say(browser.problem)
		return 1
	}
	try {
		return await runTests(browser.container)
	} finally {
		docker('rm', '--force', browser.container)
	}
}

process.exitCode = await compare()
