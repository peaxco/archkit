import type { Finding } from '../../lib/findings.ts'

/** Where GitHub and GitLab look for it. The first one that exists counts. */
export const CODE_OWNERS = ['.github/CODEOWNERS', 'CODEOWNERS', 'docs/CODEOWNERS', '.gitlab/CODEOWNERS'] as const

/**
 * A line that matches no file. Nothing warns about one: after a file moves, its changes just no longer ask its owner for
 * a review.
 */
export function checkCodeOwners(file: string, text: string, files: readonly string[]): Finding[] {
	return text.split('\n').flatMap((content, index) => {
		const pattern = patternOf(content)
		if (pattern === null) {
			return []
		}
		const matches = toRegExp(pattern)
		return files.some(one => matches.test(one))
			? []
			: [
					{
						rule: 'setup/code-owners',
						file,
						line: index + 1,
						message: `No file matches ${pattern}, so this line asks nobody for a review.`,
						fix: 'Write where the file is now, or delete the line.',
					},
				]
	})
}

/** The path in front of the owners. A space in it has a backslash. Lines with [a name] are GitLab's sections. */
function patternOf(line: string): string | null {
	const pattern = /^\s*((?:\\.|[^\s\\])+)/.exec(line)?.[1]
	return pattern === undefined || /^[#[^!]/.test(pattern) ? null : pattern.replace(/\\(.)/g, '$1')
}

/** As in .gitignore: a path with a slash in front or inside starts at the root, any other name counts in every folder. */
function toRegExp(pattern: string): RegExp {
	const start = /\/./.test(pattern) ? '^' : '^(?:.*/)?'
	const inside = pattern
		.replace(/^\//, '')
		.replace(/\/$/, '')
		.split(/(\*\*\/|\*\*|\*|\?)/)
		.map(part => WILDCARDS[part] ?? part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
		.join('')
	return new RegExp(`${start}${inside}${pattern.endsWith('/') ? '/' : '(?:/|$)'}`)
}

const WILDCARDS: Readonly<Record<string, string>> = { '**/': '(?:.*/)?', '**': '.*', '*': '[^/]*', '?': '[^/]' }
