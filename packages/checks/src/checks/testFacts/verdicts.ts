const VERDICTS = ['keep', 'fix', 'split', 'delete'] as const

type ListedFile = {
	readonly file: string
	readonly change: 'changed' | 'unchanged'
	readonly tests: readonly { readonly line: number }[]
}

type Count =
	| { readonly status: 'counted'; readonly summary: string }
	| { readonly status: 'incomplete'; readonly problems: readonly string[] }

/**
 * Adds up a review, written as one "<verdict> <file>:<line>" for each test. It refuses a list that can't be right:
 * a test that doesn't exist, a second verdict for the same test, or a changed file that was read only in part. In an
 * unchanged file only the flagged tests are read, so the others may be missing.
 */
export function countVerdicts(input: string, files: readonly ListedFile[]): Count {
	const lines = input
		.split('\n')
		.map(line => line.trim())
		.filter(line => line !== '')
	const changed = new Set(files.filter(({ change }) => change === 'changed').map(({ file }) => file))
	const known = new Set(files.flatMap(({ file, tests }) => tests.map(({ line }) => `${file}:${line}`)))
	const given = new Map<string, string>()
	const problems: string[] = []
	for (const line of lines) {
		const [verdict = '', place = ''] = line.split(/\s+/)
		if (!VERDICTS.some(one => one === verdict)) {
			problems.push(`"${line}" doesn't start with ${VERDICTS.join(', ')}.`)
		} else if (!known.has(place)) {
			problems.push(`There is no test at ${place}.`)
		} else if (given.has(place)) {
			problems.push(`${place} has two verdicts.`)
		} else {
			given.set(place, verdict)
		}
	}
	const read = new Set([...given.keys()].map(fileOf))
	const missing = [...known].filter(
		place => changed.has(fileOf(place)) && read.has(fileOf(place)) && !given.has(place),
	)
	problems.push(...missing.map(place => `${place} has no verdict, but other tests in that changed file do.`))
	if (lines.length === 0) {
		problems.push('Give one "<verdict> <file>:<line>" for each test.')
	}
	if (problems.length > 0) {
		return { status: 'incomplete', problems }
	}
	const totals = VERDICTS.map(verdict => `${verdict} ${[...given.values()].filter(one => one === verdict).length}`)
	return { status: 'counted', summary: [`${given.size} read of ${known.size}`, ...totals].join(' · ') }
}

function fileOf(place: string): string {
	return place.slice(0, place.lastIndexOf(':'))
}
