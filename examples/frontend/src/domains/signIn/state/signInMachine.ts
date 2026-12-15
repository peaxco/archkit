import { assign, fromPromise, setup } from 'xstate'

import { isWrongCode } from '../utils/isWrongCode.ts'

type Context = { readonly email: string; readonly problem: 'none' | 'notSent' | 'wrongCode' | 'notChecked' }

type Events =
	| { readonly type: 'emailEntered'; readonly email: string }
	| { readonly type: 'codeEntered'; readonly code: string }
	| { readonly type: 'changeEmail' }

/** Only for the compiler: XState reads the types of an empty object. */
const types: { readonly context?: Context; readonly events?: Events } = {}

/** Who talks to the backend is passed in with provide(), so the machine itself stays pure. */
export const signInMachine = setup({
	types,
	actors: {
		sendCode: fromPromise<void, { email: string }>(() => Promise.reject(new Error('Not provided'))),
		checkCode: fromPromise<void, { email: string; code: string }>(() => Promise.reject(new Error('Not provided'))),
	},
}).createMachine({
	id: 'signIn',
	initial: 'enterEmail',
	context: { email: '', problem: 'none' },
	states: {
		enterEmail: {
			on: {
				emailEntered: {
					target: 'sendingCode',
					actions: assign({ email: ({ event }) => event.email, problem: 'none' }),
				},
			},
		},
		sendingCode: {
			invoke: {
				src: 'sendCode',
				input: ({ context }) => ({ email: context.email }),
				onDone: 'enterCode',
				onError: { target: 'enterEmail', actions: assign({ problem: 'notSent' }) },
			},
		},
		enterCode: {
			on: {
				codeEntered: 'checkingCode',
				changeEmail: { target: 'enterEmail', actions: assign({ problem: 'none' }) },
			},
		},
		checkingCode: {
			invoke: {
				src: 'checkCode',
				input: ({ context, event }) => ({
					email: context.email,
					code: event.type === 'codeEntered' ? event.code : '',
				}),
				onDone: 'signedIn',
				onError: {
					target: 'enterCode',
					actions: assign({
						problem: ({ event }) => (isWrongCode(event.error) ? 'wrongCode' : 'notChecked'),
					}),
				},
			},
		},
		signedIn: { type: 'final' },
	},
})
