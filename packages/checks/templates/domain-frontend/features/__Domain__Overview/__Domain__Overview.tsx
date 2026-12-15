import { notReachable } from '#src/utils/notReachable.ts'
import { __Domain__Card } from '../../components/__Domain__Card.tsx'
import { use__Domain__ } from '../../hooks/use__Domain__.ts'

type Props = { readonly id: string }

export function __Domain__Overview({ id }: Props) {
	const query = use__Domain__(id)
	switch (query.status) {
		case 'pending':
			return <p role="status">Loading…</p>
		case 'error':
			return <p role="alert">This could not be loaded.</p>
		case 'success':
			return <__Domain__Card __domain__={query.data} />
		default:
			return notReachable(query)
	}
}
