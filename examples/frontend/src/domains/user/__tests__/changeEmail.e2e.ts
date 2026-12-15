import { AxeBuilder } from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

const USER = { id: 'b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11', email: 'old@example.com', status: 'active' }

test('a person changes their address', async ({ page }) => {
	await page.route(`**/user/${USER.id}`, route => route.fulfill({ json: USER }))
	await page.route(`**/user/${USER.id}/email`, route =>
		route.fulfill({ json: { ...USER, email: 'new@example.com', status: 'pendingConfirmation' } }),
	)
	await page.goto('/')
	await page.getByLabel('Email', { exact: true }).fill('new@example.com')
	await page.getByRole('button', { name: 'Change' }).click()
	await expect(page.getByRole('heading', { name: 'new@example.com' })).toBeVisible()
	expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
})
