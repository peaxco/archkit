import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

export const PACKAGE_ROOT = path.resolve(import.meta.dirname, '../..')

/** A JSON file that comes with archkit, such as configs/biome.base.json. */
export function readOwnJson(file: string): unknown {
	return JSON.parse(readFileSync(path.join(PACKAGE_ROOT, file), 'utf8'))
}

/**
 * The skills and rules of this version of archkit: inside the package once it is published, at the top of the repository
 * in a checkout.
 */
export function claudeFolder(): string {
	const packed = path.join(PACKAGE_ROOT, 'claude')
	return existsSync(path.join(packed, 'skills')) ? packed : path.resolve(PACKAGE_ROOT, '../..')
}

export function ownVersionNumber(): string {
	const manifest = readOwnJson('package.json')
	const version = typeof manifest === 'object' && manifest !== null && 'version' in manifest ? manifest.version : null
	return typeof version === 'string' ? version : '0.0.0'
}
