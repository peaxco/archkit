import type { ReactNode } from 'react'

type Props = { readonly children: ReactNode }

/** The document around every page. A page brings its own <title>. */
export function Root({ children }: Props) {
	return (
		<html lang="en">
			<head>
				<meta charSet="utf-8" />
				<meta name="viewport" content="width=device-width, initial-scale=1" />
			</head>
			<body>{children}</body>
		</html>
	)
}
