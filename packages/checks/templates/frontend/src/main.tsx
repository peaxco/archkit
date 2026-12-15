import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { App } from './app/App.tsx'
import { createQueryClient } from './lib/query/createQueryClient.ts'

const root = document.getElementById('root')
if (root === null) {
	throw new Error('index.html has no #root')
}

createRoot(root).render(
	<StrictMode>
		<QueryClientProvider client={createQueryClient()}>
			<App />
		</QueryClientProvider>
	</StrictMode>,
)
