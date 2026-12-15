import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'

import { useChangeEmail } from '../../hooks/useChangeEmail.ts'
import { emailFormSchema } from '../../schemas/emailFormSchema.ts'
import { describeChangeEmailError } from '../../utils/describeChangeEmailError.ts'
import type { User } from '../../index.ts'

type Props = { readonly user: User }

export function ChangeEmail({ user }: Props) {
	const change = useChangeEmail(user.id)
	const { register, handleSubmit, formState } = useForm({
		resolver: zodResolver(emailFormSchema),
		defaultValues: { email: user.email },
	})
	const problem = formState.errors.email?.message ?? (change.error && describeChangeEmailError(change.error))
	return (
		<form noValidate onSubmit={handleSubmit(({ email }) => change.mutate(email))}>
			<label htmlFor="email">Email</label>
			<input id="email" type="email" autoComplete="email" {...register('email')} />
			<button type="submit" disabled={change.isPending}>
				Change
			</button>
			{problem ? <p role="alert">{problem}</p> : null}
		</form>
	)
}
