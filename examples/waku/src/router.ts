import { createPages } from 'waku'

import { DraftPage } from '@/domains/draft/pages/index.ts'
import { PricingPage } from '@/domains/plan/pages/index.ts'

import { NotFoundPage } from './app/NotFoundPage.tsx'
import { Root } from './app/Root.tsx'
import { StartPage } from './app/StartPage.tsx'

/**
 * Every page of the app, from src/domains/<domain>/pages/index.ts. A static page is made once, by the build. One that reads
 * the request or data is dynamic.
 */
export const router = createPages(({ createPage, createRoot }) =>
	Promise.resolve([
		createRoot({ render: 'static', component: Root }),
		createPage({ render: 'static', path: '/', component: StartPage }),
		createPage({ render: 'static', path: '/404', component: NotFoundPage }),
		createPage({ render: 'dynamic', path: '/pricing', component: PricingPage }),
		createPage({ render: 'dynamic', path: '/draft/[id]', component: DraftPage }),
	]),
)
