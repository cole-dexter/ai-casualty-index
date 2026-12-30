import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import companies from '../src/companies.json' with { type: 'json' }

test.use({
  baseURL: process.env.TEST_URL || 'http://localhost:5173',
  launchOptions: process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
})

test('company exploration, keyboard access, search and export', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('./')
  const cards = page.locator('.stock')
  await expect(cards.first()).toContainText('Adobe')
  await expect(page.locator('.mark')).toHaveCount(companies.length)
  await expect
    .poll(() =>
      page
        .locator('.mark')
        .evaluateAll((els) => els.every((el) => (el as HTMLImageElement).naturalWidth > 0)),
    )
    .toBeTruthy()
  const initial = await cards.first().locator('.change').innerText()
  await page.getByRole('button', { name: '3Y' }).click()
  await expect(cards.first().locator('.change')).not.toHaveText(initial)
  await cards.first().locator('.plot').hover()
  await expect(page.locator('.tooltip')).toBeVisible()
  await cards.first().locator('.plot').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('AI-related selloff')
  await dialog.getByText('Show on chart').click()
  await expect(dialog.locator('.highlight')).toBeVisible()
  await dialog.getByText('Back to 3Y').click()
  await expect(dialog.locator('.highlight')).toHaveCount(0)
  await dialog.getByText('5Y').click()
  const plot = dialog.getByRole('slider')
  await plot.press('Home')
  await expect(plot).toHaveAttribute('aria-valuenow', '0')
  await plot.press('ArrowRight')
  await expect(plot).toHaveAttribute('aria-valuenow', '1')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await page.getByText('methodology').click()
  await expect(dialog).toContainText('20%')
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toHaveCount(0)
  await page.keyboard.press('/')
  const search = page.getByRole('searchbox')
  await expect(search).toBeFocused()
  await search.fill('CHGG')
  await expect(cards).toHaveCount(1)
  await page.getByRole('combobox').selectOption('Freelance')
  await page.getByText('Clear filters').click()
  await page.getByRole('combobox').selectOption('Freelance')
  await expect(cards).toHaveCount(2)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export CSV' }).click()
  const csv = await readFile(await (await download).path(), 'utf8')
  expect(csv.split('\r\n')).toHaveLength(3)
  expect(csv).toContain('UPWK')
  await page.getByRole('button', { name: 'List view' }).click()
  await page.getByText('Company', { exact: true }).click()
  await expect(cards.first()).toContainText('Fiverr')
  await page.getByText('Company', { exact: true }).click()
  await expect(cards.first()).toContainText('Upwork')
  await page.getByRole('button', { name: 'Switch to dark mode' }).click()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.locator('.rows .stock')).toHaveCount(2)
  await page.getByRole('button', { name: 'Grid view' }).click()
  await page.getByRole('button', { name: 'View Fiverr details' }).click()
  await expect(dialog).toContainText('Fiverr')
  await page.goBack()
  await expect(dialog).toHaveCount(0)
  expect(errors).toEqual([])
})

test('compact screens, direct links and changing ranges', async ({ page }) => {
  await page.goto('./#CHGG')
  await expect(page.getByRole('dialog')).toContainText('Chegg')
  await page.getByRole('button', { name: 'Close' }).click()
  for (const width of [320, 390, 600, 768, 900, 1100, 1440]) {
    await page.setViewportSize({ width, height: 845 })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toEqual(width)
    await page.getByRole('button', { name: '5Y' }).click()
    await page.getByRole('button', { name: '1M' }).click()
  }
})
