import { AxeBuilder } from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

test('a visitor hears that the service with the order items is down', async ({ page }) => {
	await page.goto('/orderItem/b3f1c8e2-5d7a-4c1e-9a6b-2f8d0e4c7a11')
	await expect(page.getByRole('heading', { name: 'Order item' })).toBeVisible()
	await expect(page.getByRole('alert')).toHaveText('This could not be loaded.')
	expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
})
