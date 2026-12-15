export function notReachable(value: never): never {
	throw new Error(`Should not be reached: ${JSON.stringify(value)}`)
}
