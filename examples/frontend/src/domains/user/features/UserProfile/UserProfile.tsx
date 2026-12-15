import { notReachable } from '#src/utils/notReachable.ts'
import { UserCard } from '../../components/UserCard.tsx'
import { useUser } from '../../hooks/useUser.ts'
import { ChangeEmail } from '../ChangeEmail/index.ts'

type Props = { readonly id: string }

export function UserProfile({ id }: Props) {
	const query = useUser(id)
	switch (query.status) {
		case 'pending':
			return <p role="status">Loading…</p>
		case 'error':
			return <p role="alert">This could not be loaded.</p>
		case 'success':
			return (
				<>
					<UserCard user={query.data} />
					{query.data.status === 'disabled' ? null : <ChangeEmail user={query.data} />}
				</>
			)
		default:
			return notReachable(query)
	}
}
