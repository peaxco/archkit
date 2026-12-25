import { AxeBuilder } from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

test('a visitor hears that the prices are missing when the service is down', async ({ page }) => {
	await page.goto('/pricing')
	await expect(page.getByRole('alert')).toContainText('try again')
	expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
})
