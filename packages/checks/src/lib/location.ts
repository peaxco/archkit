/** Where a file sits in src/domains/<domain>/<folder>/<unit>/..., or outside every domain. */
export type Location =
	| { readonly kind: 'outside' }
	| { readonly kind: 'domainRoot'; readonly domain: string; readonly name: string }
	| {
			readonly kind: 'domainFolder'
			readonly domain: string
			readonly folder: string
			readonly rest: readonly string[]
	  }

/** A domain with few constants keeps them in one file beside its folders, and the rules of constants/ apply to it. */
export const CONSTANTS_FILE = 'constants.ts'

export function locate(file: string): Location {
	const [src, domains, domain, third, ...rest] = file.split('/')
	if (src !== 'src' || domains !== 'domains' || domain === undefined || third === undefined) {
		return { kind: 'outside' }
	}
	if (rest.length === 0 && third === CONSTANTS_FILE) {
		return { kind: 'domainFolder', domain, folder: 'constants', rest: [third] }
	}
	if (rest.length === 0) {
		return { kind: 'domainRoot', domain, name: third }
	}
	return { kind: 'domainFolder', domain, folder: third, rest }
}
