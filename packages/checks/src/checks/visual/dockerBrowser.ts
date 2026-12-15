import { outputOf, run } from '../../lib/run.ts'

const PORT_INSIDE = 3000
const ATTEMPTS = 60

type Browser =
	| { readonly status: 'ready'; readonly endpoint: string; readonly container: string }
	| { readonly status: 'unavailable'; readonly reason: string }
	| { readonly status: 'broken'; readonly reason: string }

/** Starts Playwright's browser server in its official image, on a free port of this machine only. */
export function startBrowser(root: string, version: string): Browser {
	if (outputOf(root, 'docker', ['info', '--format', '{{.ServerVersion}}']) === null) {
		return { status: 'unavailable', reason: 'Docker is not running. Screenshots are compared only in Docker.' }
	}
	const started = run(root, 'docker', [
		...['run', '--detach', '--rm', '--init', '--ipc=host', '--publish', `127.0.0.1::${PORT_INSIDE}`],
		`mcr.microsoft.com/playwright:v${version}-noble`,
		...['npx', '--yes', `playwright@${version}`, 'run-server', '--port', `${PORT_INSIDE}`, '--host', '0.0.0.0'],
	])
	if (started.status === 'missing') return { status: 'broken', reason: 'docker is missing' }
	if (started.exitCode !== 0) return { status: 'broken', reason: started.output.trim() }
	const container = started.stdout.trim()
	const address = waitForAddress(root, container)
	if (address !== null) return { status: 'ready', endpoint: `ws://${address}/`, container }
	run(root, 'docker', ['rm', '--force', container])
	return { status: 'broken', reason: `The browser server did not start within ${ATTEMPTS} seconds.` }
}

function waitForAddress(root: string, container: string): string | null {
	for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
		const logs = run(root, 'docker', ['logs', container])
		const isListening = logs.status === 'finished' && logs.output.includes('Listening on')
		const address = isListening ? outputOf(root, 'docker', ['port', container, `${PORT_INSIDE}`]) : null
		if (address !== null) return address.split('\n')[0] ?? null
		run(root, 'sleep', ['1'])
	}
	return null
}
