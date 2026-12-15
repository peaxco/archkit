import { notReachable } from '#src/utils/notReachable.ts'
import type { __Domain__ } from '../index.ts'

type Props = { readonly __domain__: __Domain__ }

export function __Domain__Card({ __domain__ }: Props) {
	return (
		<article>
			<h2>__Domain__</h2>
			<p>{describe(__domain__)}</p>
		</article>
	)
}

function describe(__domain__: __Domain__): string {
	switch (__domain__.status) {
		case 'active':
			return 'Active'
		case 'archived':
			return `Archived on ${__domain__.archivedAt.toISOString().slice(0, 10)}`
		default:
			return notReachable(__domain__)
	}
}
