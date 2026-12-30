import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import companies from '../src/companies.json' with { type: 'json' }
import { screen, percent, performance, type History } from '../src/market.ts'

test.use({
  baseURL: process.env.TEST_URL || 'http://localhost:5173',
  launchOptions: process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
})

// Membership can change every trading day, including on the scheduled update.
const prices: History = JSON.parse(readFileSync('public/prices.json', 'utf8'))
const listed = companies.filter((c) => !c.archive)
const active = listed.filter((c) => screen(prices[c.ticker], c)?.reason === null)

test('portfolio navigation and sticky search', async ({ page }) => {
  await page.goto('./')
  const nav = page.getByRole('navigation')
  await expect(nav.getByRole('link', { name: /portfolio/i })).toHaveAttribute('href', 'https://co-dex.io/')
  await expect(nav.getByRole('link', { name: /github/i })).toHaveAttribute(
    'href',
    'https://github.com/cole-dexter/ai-casualty-index',
  )
  const search = page.getByRole('searchbox')
  await page.getByRole('contentinfo').scrollIntoViewIfNeeded()
  await expect(search).toBeInViewport()
  await page.keyboard.press('/')
  await expect(search).toBeFocused()
  await search.fill(active[0].name[0])
  await expect(page.locator('.stock').first()).toBeInViewport()
  await search.press('Escape')
  await expect(search).toHaveValue('')
  await expect(search).toBeFocused()
  await search.press('Escape')
  await expect(search).not.toBeFocused()
})

test('company exploration, keyboard access, search and export', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('./')
  const cards = page.locator('#companies .stock')
  const first = active[0]
  await expect(cards.locator('.ticker')).toHaveText(active.map((c) => c.ticker))
  await expect(cards.locator('.mark')).toHaveCount(active.length)
  await expect
    .poll(() =>
      page
        .locator('.mark')
        .evaluateAll((els) => els.every((el) => (el as HTMLImageElement).naturalWidth > 0)),
    )
    .toBeTruthy()
  await expect(page.getByRole('button', { name: '3Y' })).toHaveAttribute('aria-pressed', 'true')
  const quotes = prices[first.ticker]
  await expect(cards.first().locator('.change')).toHaveText(percent(performance(quotes, '3Y').change))
  await page.getByRole('button', { name: '1M' }).click()
  await expect(cards.first().locator('.change')).toHaveText(percent(performance(quotes, '1M').change))
  await expect(cards).toHaveCount(active.length)
  await cards.first().locator('.plot').hover()
  await expect(page.locator('.tooltip')).toBeVisible()
  await cards.first().locator('.plot').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Reported selloff')
  await expect(dialog).toContainText('Since the selloff began')
  await dialog.getByText('Show on chart').click()
  await expect(dialog.locator('.highlight')).toBeVisible()
  await expect(dialog.locator('.change')).toHaveText(percent(screen(quotes, first)!.sinceStart))
  await expect(dialog.locator('.price strong')).toHaveText(
    await cards.first().locator('.price strong').innerText(),
  )
  await dialog.getByText('Back to 1M').click()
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
  await expect(dialog).toContainText(active.length + ' of ' + listed.length)
  await expect(dialog).toContainText('63 of the last 126')
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toHaveCount(0)
  await page.keyboard.press('/')
  const search = page.getByRole('searchbox')
  await expect(search).toBeFocused()
  await search.fill('CRWD')
  await expect(cards).toHaveCount(0)
  await expect(page.locator('.excluded')).toContainText('CrowdStrike is outside the index')
  await expect(page.locator('.excluded')).toContainText(percent(performance(prices.CRWD, '3Y').change))
  await expect(page.getByRole('button', { name: 'Export CSV' })).toBeDisabled()
  await page.getByText('Clear filters').click()

  const demand = active.filter((c) => c.evidence === 'demand')
  await page.getByLabel('Filter by AI evidence').selectOption('demand')
  await expect(cards.locator('.ticker')).toHaveText(demand.map((c) => c.ticker))
  await page.reload()
  await expect(cards).toHaveCount(demand.length)
  await page.getByLabel('Filter by AI evidence').selectOption('')
  const sector = first.sector
  const group = active.filter((c) => c.sector === sector)
  await search.fill(active.find((c) => c.sector !== sector)!.ticker)
  await page.getByLabel('Filter by sector').selectOption(sector)
  await page.getByText('Clear filters').click()
  await page.getByLabel('Filter by sector').selectOption(sector)
  await expect(cards).toHaveCount(group.length)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export CSV' }).click()
  const csv = await readFile(await (await download).path(), 'utf8')
  expect(csv.split('\r\n')).toHaveLength(group.length + 1)
  expect(csv).toContain('3Y return (%)')
  expect(csv).toContain('Return since selloff start (%)')
  expect(csv).toContain(first.ticker)
  expect(csv).not.toContain('CRWD')
  expect(csv).not.toContain('GETY')
  const sorted = group.map((c) => c.name).sort((a, b) => a.localeCompare(b))
  await page.getByRole('button', { name: 'List view' }).click()
  await page.getByText('Company', { exact: true }).click()
  await expect(cards.locator('h2')).toHaveText(sorted)
  await page.getByText('Company', { exact: true }).click()
  await expect(cards.locator('h2')).toHaveText(sorted.reverse())
  await page.getByRole('button', { name: 'Switch to dark mode' }).click()
  const browserColor = page.locator('meta[name="theme-color"][media*="light"]')
  await expect(browserColor).toHaveAttribute('content', '#000000')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.locator('#companies.rows .stock')).toHaveCount(group.length)
  await expect(browserColor).toHaveAttribute('content', '#000000')
  await page.getByRole('button', { name: 'Grid view' }).click()
  await page.getByRole('button', { name: 'View ' + first.name + ' details' }).click()
  await expect(dialog).toContainText(first.name)
  await page.goBack()
  await expect(dialog).toHaveCount(0)
  expect(errors).toEqual([])
})

test('compact screens, direct links and changing ranges', async ({ page }) => {
  await page.goto('./#CRWD')
  await expect(page.getByRole('dialog')).toContainText('CrowdStrike is outside the index')
  await expect(page.getByRole('dialog').getByRole('slider')).toHaveCount(0)
  await page.goto('./#' + active[0].ticker)
  await expect(page.getByRole('dialog')).toContainText(active[0].name)
  await page.getByRole('button', { name: 'Close' }).click()
  for (const width of [320, 390, 600, 651, 681, 768, 900, 961, 1100, 1440]) {
    await page.setViewportSize({ width, height: 845 })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toEqual(width)
    await page.getByRole('button', { name: '5Y' }).click()
    await page.getByRole('button', { name: '1M' }).click()
  }
  const longestSector = active.map((c) => c.sector).sort((a, b) => b.length - a.length)[0]
  await page.getByLabel('Filter by sector').selectOption(longestSector)
  await page.getByLabel('Filter by AI evidence').selectOption('specific')
  for (const width of [320, 390, 681, 768]) {
    await page.setViewportSize({ width, height: 845 })
    await expect
      .poll(() => page.locator('.toolbar').evaluate((el) => el.scrollWidth - el.clientWidth))
      .toBe(0)
  }
})

test('a snapshot with no eligible stocks still explains the criteria', async ({ page }) => {
  await page.route('**/prices.json', (route) => route.fulfill({ json: { CRWD: prices.CRWD } }))
  await page.goto('./')
  await expect(page.getByRole('status')).toContainText('No companies currently qualify.')
  await page.getByText('methodology').click()
  await expect(page.getByRole('dialog')).toContainText('0 of ' + listed.length)
})

test('Getty Images is searchable separately from current quotes, including by its OTC ticker', async ({ page }) => {
  await page.goto('./')
  const archive = page.getByRole('complementary', { name: 'Former listings' })
  await expect(archive).toContainText('Last NYSE close · Sep 28, 2026')
  await expect(archive.locator('.change')).toHaveText('−98.69%')
  await expect(page.locator('.meta time')).toHaveAttribute('datetime', prices.ADBE.at(-1)![0])
  const search = page.getByRole('searchbox')
  for (const term of ['getty', 'GETY', 'getyq']) {
    await search.fill(term)
    await expect(archive).toContainText('Getty Images')
    await expect(page.locator('#companies .stock')).toHaveCount(0)
    await expect(page.locator('.empty')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Export CSV' })).toBeDisabled()
  }
  await page.setViewportSize({ width: 320, height: 760 })
  await page.getByRole('button', { name: 'View Getty Images details' }).click()
  await expect(page).toHaveURL(/#GETY$/)
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('GETYQ')
  await expect(dialog).toContainText('Chapter 11')
  await expect(dialog).toContainText('−9.18%')
  await expect(dialog.getByRole('link', { name: /Reuters/ })).toHaveAttribute('href', /rappler\.com/)
  await dialog.getByText('Show on chart').click()
  await expect(dialog.locator('.highlight')).toBeVisible()
  await expect(dialog.locator('.change')).toHaveText('−95.77%')
  await page.goto('./#GETYQ')
  await expect(dialog).toContainText('Former NYSE listing')
  await expect(dialog.locator('.price strong')).toContainText('$0.0829')
})
