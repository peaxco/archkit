import { AxeBuilder } from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

test('the app starts and is accessible', async ({ page }) => {
	await page.goto('/')
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
	expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
})

test('its own addresses answer', async ({ request }) => {
	const response = await request.get('/api/health')
	expect(await response.json()).toEqual({ status: 'ok' })
	expect(response.headers()['x-request-id']).toBeTruthy()
})

test('an unknown page says so', async ({ page }) => {
	const response = await page.goto('/nowhere')
	expect(response?.status()).toBe(404)
	await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible()
})
