import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'

import { NotFoundPage } from '../NotFoundPage.tsx'
import { Root } from '../Root.tsx'
import { StartPage } from '../StartPage.tsx'

it.each([
	[StartPage, '__name__'],
	[NotFoundPage, 'Page not found'],
])('puts a page with a title and a heading into the document', (Page, text) => {
	const html = renderToStaticMarkup(
		<Root>
			<Page />
		</Root>,
	)
	expect(html).toContain('<html lang="en">')
	expect(html).toContain(`<title>${text}</title>`)
	expect(html).toContain(`<h1>${text}</h1>`)
})
