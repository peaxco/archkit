import { readFileSync } from 'node:fs'
import path from 'node:path'

export const PACKAGE_ROOT = path.resolve(import.meta.dirname, '../..')

/** A JSON file that comes with archkit, such as configs/biome.base.json. */
export function readOwnJson(file: string): unknown {
	return JSON.parse(readFileSync(path.join(PACKAGE_ROOT, file), 'utf8'))
}
