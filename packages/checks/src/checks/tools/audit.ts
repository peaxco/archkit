import { hasUncommittedWork } from '../../lib/git.ts'
import { run } from '../../lib/run.ts'
import { withSnapshot } from '../../lib/snapshot.ts'
import type { RunResult } from '../../lib/run.ts'

const WEAKENED = /^weakened-tests:/
/** All that fallow writes about weakened tests: the findings, and the gate's own lines. */
const ABOUT_WEAKENED = /^weakened-tests:|^\[X\] Guardrail-weakening gate failed|^ +.+: test-weakened: /
/** What never fails the audit by itself. */
const HARMLESS = /^$|^added-suppression:/

/**
 * fallow's audit of the change. fallow compares files by what git knows. When a file is renamed to one that git doesn't
 * know yet, fallow takes its code for deleted and excuses the removal of its tests, which CI then finds. It also reports
 * tests that only moved to such a file. So with uncommitted work, the weakened tests come from a copy where that work is
 * committed. The rest is read in the project, as the copy has no installed packages. fallow takes no other index than the
 * project's own, which is not archkit's to change.
 */
export function runAudit(root: string, args: readonly string[], timeoutMs?: number): RunResult {
	const result = run(root, 'fallow', args, {}, timeoutMs)
	if (!hasAnswer(result) || !hasUncommittedWork(root)) {
		return result
	}
	const committed = withSnapshot(root, folder =>
		// The weakened tests come with any analysis. This is the fastest.
		run(root, 'fallow', [...args, '--only', 'architecture', '--root', folder], {}, timeoutMs),
	)
	if (committed === null || !hasAnswer(committed)) {
		return result
	}
	const rest = result.output.split('\n').filter(line => !ABOUT_WEAKENED.test(line))
	const weakened = committed.stdout.split('\n').filter(line => WEAKENED.test(line))
	const exitCode = Math.max(
		rest.every(line => HARMLESS.test(line)) ? 0 : result.exitCode,
		weakened.length > 0 ? committed.exitCode : 0,
	)
	return { ...result, exitCode, output: [...weakened, ...rest].join('\n') }
}

/** fallow ends with 1 when it found something. More than that means that it couldn't read the project. */
function hasAnswer(result: RunResult): result is Extract<RunResult, { readonly status: 'finished' }> {
	return result.status === 'finished' && !result.timedOut && result.exitCode <= 1
}
