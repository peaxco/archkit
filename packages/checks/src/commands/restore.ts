import { isDeepStrictEqual } from 'node:util'

import { z } from 'zod'

import { jsonObject } from '../lib/sharedConfigs.ts'
import type { JsonObject } from '../lib/sharedConfigs.ts'

type Json = JsonObject[string]

/**
 * archkit's settings put back into the project's: its values where they differ, its list items where they are missing.
 * Keys and items the project added stay. This is what setup checks, so a config after sync passes it.
 */
export function restore(expected: Json, actual: Json | undefined): Json {
	if (Array.isArray(expected)) {
		if (!Array.isArray(actual)) {
			return expected
		}
		return restoreList(expected, actual)
	}
	const archkits = jsonObject.safeParse(expected)
	const own = jsonObject.safeParse(actual)
	if (!archkits.success || !own.success) {
		return expected
	}
	const merged: JsonObject = { ...own.data }
	for (const [key, value] of Object.entries(archkits.data)) {
		merged[key] = restore(value, own.data[key])
	}
	return merged
}

/** Two items with one name, such as fallow's zones, are the same item: a second one would contradict the first. */
function restoreList(expected: readonly Json[], actual: readonly Json[]): Json {
	const isSame = (a: Json, b: Json) => isDeepStrictEqual(a, b) || (nameOf(a) !== null && nameOf(a) === nameOf(b))
	const own = actual.map(one => {
		const archkits = expected.find(item => isSame(item, one))
		return archkits === undefined ? one : restore(archkits, one)
	})
	const missing = expected.filter(item => !actual.some(one => isSame(item, one)))
	const added = own.filter(one => !expected.some(item => isSame(item, one)))
	return missing.length === 0 ? own : [...expected.map(item => own.find(one => isSame(item, one)) ?? item), ...added]
}

function nameOf(item: Json): string | null {
	const named = z.looseObject({ name: z.string() }).safeParse(item)
	return named.success ? named.data.name : null
}
