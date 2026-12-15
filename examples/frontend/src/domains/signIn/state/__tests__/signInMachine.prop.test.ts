import { fc, test } from '@fast-check/vitest'
import { expect } from 'vitest'
import { getInitialSnapshot, getNextSnapshot } from 'xstate'

import { signInMachine } from '../signInMachine.ts'

const email = fc.record({ type: fc.constant('emailEntered' as const), email: fc.string({ minLength: 1 }) })
const code = fc.record({ type: fc.constant('codeEntered' as const), code: fc.string() })
const back = fc.record({ type: fc.constant('changeEmail' as const) })

test.prop([fc.array(fc.oneof(email, code, back))])('never asks for a code without an address', events => {
	const { value, context } = events.reduce(
		(snapshot, event) => getNextSnapshot(signInMachine, snapshot, event),
		getInitialSnapshot(signInMachine),
	)
	expect(value === 'enterEmail' || context.email !== '').toBe(true)
})
