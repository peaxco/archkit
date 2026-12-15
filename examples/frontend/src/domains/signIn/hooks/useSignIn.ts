import { useMachine } from '@xstate/react'
import { fromPromise } from 'xstate'

import { checkCode } from '../api/checkCode.ts'
import { sendCode } from '../api/sendCode.ts'
import { signInMachine } from '../state/signInMachine.ts'

const connected = signInMachine.provide({
	actors: {
		sendCode: fromPromise(({ input, signal }) => sendCode(input.email, signal)),
		checkCode: fromPromise(({ input, signal }) => checkCode(input.email, input.code, signal)),
	},
})

export function useSignIn() {
	const [snapshot, send] = useMachine(connected)
	return { step: snapshot.value, context: snapshot.context, send }
}
