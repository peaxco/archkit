/**
 * While a check runs inside sharedWork, what it reads is kept for the next one: each file is parsed once, and each folder
 * gets one compiler. Nothing changes the files meanwhile, because the checks only read them.
 */
let sharing = false
const onEnd: (() => void)[] = []

export function sharedWork<Result>(work: () => Result): Result {
	if (sharing) {
		return work()
	}
	sharing = true
	try {
		return work()
	} finally {
		sharing = false
		for (const end of onEnd.splice(0)) {
			end()
		}
	}
}

/** Whether what is read now may be kept, and until when: end runs once sharedWork is over. */
export function keepUntilShared(end: () => void): boolean {
	if (sharing) {
		onEnd.push(end)
	}
	return sharing
}
