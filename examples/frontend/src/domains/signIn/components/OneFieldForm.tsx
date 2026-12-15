import { useId } from 'react'
import { useForm } from 'react-hook-form'

type Props = {
	readonly label: string
	readonly action: string
	readonly problem: string | null
	readonly progress: 'idle' | 'sending'
	readonly onSubmit: (value: string) => void
}

export function OneFieldForm({ label, action, problem, progress, onSubmit }: Props) {
	const id = useId()
	const { register, handleSubmit } = useForm({ defaultValues: { value: '' } })
	return (
		<form onSubmit={handleSubmit(({ value }) => onSubmit(value))}>
			<label htmlFor={id}>{label}</label>
			<input id={id} {...register('value', { required: true })} />
			<button type="submit" disabled={progress === 'sending'}>
				{action}
			</button>
			{problem === null ? null : <p role="alert">{problem}</p>}
		</form>
	)
}
