#!/usr/bin/env node
/**
 * Checks the Node version before anything else is loaded: on an older Node, archkit's own code fails with errors that say
 * nothing about the cause, such as "Map.groupBy is not a function". So this file uses nothing newer than Node 18 has.
 */
import { readFileSync } from 'node:fs'

const engines = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).engines.node
const [major = 0, minor = 0] = engines
	.replace(/^>=\s*/, '')
	.split('.')
	.map(Number)
const [ownMajor = 0, ownMinor = 0] = process.versions.node.split('.').map(Number)

if (ownMajor < major || (ownMajor === major && ownMinor < minor)) {
	console.error(`archkit needs Node ${engines.replace(/^>=\s*/, '')} or newer, and this is ${process.version}.`)
	console.error('Switch to it, for example with "nvm use", and run the command again.')
	process.exitCode = 2
} else {
	await import('./main.ts')
}
