import { notReachable } from '#src/utils/notReachable.ts'
import { OneFieldForm } from '../../components/OneFieldForm.tsx'
import { useSignIn } from '../../hooks/useSignIn.ts'

const PROBLEMS = {
	none: null,
	notSent: 'We could not send a code. Try again.',
	wrongCode: 'That code is not right.',
	notChecked: 'We could not check the code. Try again.',
} satisfies Record<ReturnType<typeof useSignIn>['context']['problem'], string | null>

export function SignIn() {
	const { step, context, send } = useSignIn()
	switch (step) {
		case 'enterEmail':
		case 'sendingCode':
			return (
				<OneFieldForm
					key="email"
					label="Your email"
					action="Send code"
					problem={PROBLEMS[context.problem]}
					progress={step === 'sendingCode' ? 'sending' : 'idle'}
					onSubmit={email => send({ type: 'emailEntered', email })}
				/>
			)
		case 'enterCode':
		case 'checkingCode':
			return (
				<>
					<OneFieldForm
						key="code"
						label={`Code sent to ${context.email}`}
						action="Sign in"
						problem={PROBLEMS[context.problem]}
						progress={step === 'checkingCode' ? 'sending' : 'idle'}
						onSubmit={code => send({ type: 'codeEntered', code })}
					/>
					<button
						type="button"
						disabled={step === 'checkingCode'}
						onClick={() => send({ type: 'changeEmail' })}
					>
						Use another address
					</button>
				</>
			)
		case 'signedIn':
			return <p role="status">Signed in as {context.email}</p>
		default:
			return notReachable(step)
	}
}
