/** Ends a switch over a union. A new member that isn't handled becomes a type error here. */
export function notReachable(value: never): never {
	throw new Error(`Should not be reached: ${JSON.stringify(value)}`)
}
