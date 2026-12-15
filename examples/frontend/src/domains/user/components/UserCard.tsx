import { notReachable } from '#src/utils/notReachable.ts'
import type { User } from '../index.ts'

type Props = { readonly user: User }

export function UserCard({ user }: Props) {
	return (
		<article>
			<h2>{user.email}</h2>
			<p>{describeStatus(user)}</p>
		</article>
	)
}

const REASONS = {
	abuse: 'Disabled because of abuse',
	userRequest: 'Disabled at their own request',
} satisfies Record<Extract<User, { status: 'disabled' }>['disabledReason'], string>

function describeStatus(user: User): string {
	switch (user.status) {
		case 'pendingConfirmation':
			return 'Waiting for confirmation'
		case 'active':
			return 'Active'
		case 'disabled':
			return REASONS[user.disabledReason]
		default:
			return notReachable(user)
	}
}
