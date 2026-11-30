import { expect, test } from '@playwright/test'
import { storageStateFor } from './helpers/users.ts'

test.describe('Customer home on a phone', () => {
  test.use({ storageState: storageStateFor('customer'), viewport: { width: 375, height: 812 } })

  test('the primary action fits before scrolling and opens the request form', async ({ page }) => {
    await page.goto('/customer')
    const main = page.getByRole('main')
    await expect(main.getByText('Last payment', { exact: true })).toBeVisible()
    const action = main.getByRole('link', { name: 'Create request', exact: true })
    await expect(action).toBeInViewport({ ratio: 1 })
    await action.focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/customer\/requests\/new$/)
    await expect(main.getByRole('heading', { level: 1, name: 'New request' })).toBeFocused()
  })
})

test.describe('Outbound queue filters', () => {
  test.use({ storageState: storageStateFor('outbound') })

  test('the keyboard disclosure preserves drafts and applies a removable severity filter', async ({ page }) => {
    await page.goto('/outbound')
    const filters = page.getByRole('region', { name: 'Filters', exact: true })
    const more = filters.locator('summary').filter({ hasText: 'More filters' })
    const severity = filters.getByRole('checkbox', { name: 'Critical', exact: true })
    await expect(filters.getByLabel('Case ID')).toBeVisible()
    await expect(severity).toBeHidden()

    await more.focus()
    await page.keyboard.press('Enter')
    await severity.check()
    await more.focus()
    await page.keyboard.press('Space')
    await expect(severity).toBeHidden()
    await expect(page).not.toHaveURL(/severity=/)

    await filters.getByRole('button', { name: 'Apply', exact: true }).click()
    await expect(page).toHaveURL(/[?&]severity=CRITICAL(?:&|$)/)
    const remove = filters.getByRole('button', { name: 'Remove Severity: Critical' })
    await remove.click()
    await expect(page).not.toHaveURL(/severity=/)
  })
})
