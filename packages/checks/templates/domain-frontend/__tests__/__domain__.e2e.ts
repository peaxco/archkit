import { AxeBuilder } from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

const ID = 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11'

test('a visitor sees the __domain__', async ({ page }) => {
	await page.route(`**/__domain__/${ID}`, route => route.fulfill({ json: { status: 'active', id: ID } }))
	await page.goto('/')
	await expect(page.getByRole('heading', { name: '__Domain__' })).toBeVisible()
	expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
})
