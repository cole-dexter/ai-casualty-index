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
  await expect(nav.getByRole('button', { name: 'Methodology' })).toBeVisible()
  await expect(nav.getByRole('button', { name: 'Export CSV' })).toHaveCount(0)
  await expect(page.locator('.meta button')).toHaveCount(0)
  await page.getByRole('link', { name: /Jump to \d+ former listings?/ }).click()
  await expect(page).toHaveURL(/#former$/)
  await expect(page.getByRole('heading', { name: 'former listings' })).toBeInViewport()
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

test('portfolio and methodology icons respect motion preferences on hover and keyboard focus', async ({ page }) => {
  const nav = page.getByRole('navigation')
  const portfolio = nav.getByRole('link', { name: /portfolio/i })
  const methodology = nav.getByRole('button', { name: 'Methodology' })
  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    await page.emulateMedia({ reducedMotion })
    await page.goto('./')
    for (const control of [portfolio, methodology]) {
      const animated = () => control.locator('svg').evaluate(svg => svg.getAnimations({ subtree: true }).length > 0)
      await control.hover()
      await expect.poll(animated).toBe(reducedMotion === 'no-preference')
      if (control === portfolio) {
        // The door swings while the house stays in place.
        expect(await portfolio.locator('svg').evaluate(svg => svg.getAnimations().length)).toBe(0)
      }
      await page.mouse.move(0, 0)
      await expect.poll(animated).toBe(false)
      await control.press('Tab')
      await page.keyboard.press('Shift+Tab')
      await expect(control).toBeFocused()
      await expect.poll(animated).toBe(reducedMotion === 'no-preference')
    }
  }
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
  const method = page.getByRole('navigation').getByRole('button', { name: 'Methodology' })
  await method.click()
  await expect(page).toHaveURL(/#methodology$/)
  await expect(dialog).toContainText(active.length + ' of ' + listed.length)
  await expect(dialog).toContainText('63 of the last 126')
  await expect(dialog).toContainText('20 consecutive closes')
  await expect(dialog).toContainText('final exchange close')
  await expect(dialog.getByRole('link', { name: 'Coverage review' })).toHaveAttribute(
    'href', /docs\/coverage-review\.md$/,
  )
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toHaveCount(0)
  await page.keyboard.press('/')
  const search = page.getByRole('searchbox')
  await expect(search).toBeFocused()
  await search.fill('CRWD')
  await expect(cards).toHaveCount(0)
  await expect(page.locator('.excluded')).toContainText('CrowdStrike is outside the index')
  await expect(page.locator('.excluded')).toContainText(percent(performance(prices.CRWD, '3Y').change))
  await method.click()
  await expect(page.getByRole('button', { name: 'Export CSV' })).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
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
  await method.click()
  await expect(dialog.getByRole('button', { name: 'Export CSV' })).toContainText(group.length + ' current · 1M')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export CSV' }).click()
  const csv = await readFile(await (await download).path(), 'utf8')
  expect(csv.split('\r\n')).toHaveLength(group.length + 1)
  expect(csv).toContain('3Y return (%)')
  expect(csv).toContain('Return since selloff start (%)')
  expect(csv).toContain(first.ticker)
  expect(csv).not.toContain('CRWD')
  expect(csv).not.toContain('GETY')
  expect(csv).not.toContain('LPSN')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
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
  await page.getByRole('navigation').getByRole('button', { name: 'Methodology' }).click()
  await expect(page.getByRole('dialog')).toContainText('0 of ' + listed.length)
})

test('methodology opens directly on a narrow screen and closes back to the filtered view', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 })
  await page.goto('./?q=GETY#methodology')
  const dialog = page.getByRole('dialog', { name: 'Methodology' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Export CSV' })).toBeDisabled()
  await expect.poll(() => dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(page).toHaveURL(/\?q=GETY$/)
  await expect(page.getByRole('searchbox')).toHaveValue('GETY')
})

test('Getty Images is searchable separately from current quotes, including by its OTC ticker', async ({ page }) => {
  await page.goto('./')
  const archive = page.getByRole('complementary', { name: 'Former listings' })
  await expect(archive).toContainText('Last NYSE close · Sep 28, 2026')
  await expect(archive.locator('.stock').filter({ hasText: 'GETY' }).locator('.change')).toHaveText('−98.69%')
  await expect(page.locator('.meta time')).toHaveAttribute('datetime', prices.ADBE.at(-1)![0])
  const search = page.getByRole('searchbox')
  for (const term of ['getty', 'GETY', 'getyq']) {
    await search.fill(term)
    await expect(archive).toContainText('Getty Images')
    await expect(page.locator('#companies .stock')).toHaveCount(0)
    await expect(page.locator('.empty')).toHaveCount(0)
  }
  await page.getByRole('navigation').getByRole('button', { name: 'Methodology' }).click()
  await expect(page.getByRole('button', { name: 'Export CSV' })).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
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

test('an acquired company stops at its last exchange close without a successor ticker', async ({ page }) => {
  await page.goto('./?q=LPSN')
  const archive = page.getByRole('complementary', { name: 'Former listings' })
  await expect(archive.locator('.stock')).toHaveCount(1)
  await expect(archive).toContainText('Last Nasdaq close · Sep 3, 2026')
  await expect(archive.locator('.change')).toHaveText('−95.00%')
  await expect(page.locator('.meta')).toContainText('1 former listing')
  await archive.getByRole('button', { name: 'View LivePerson details' }).click()
  await expect(page).toHaveURL(/#LPSN$/)
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('SoundHound AI')
  await expect(dialog).not.toContainText('later traded as')
  await expect(dialog).toContainText('−18.94%')
  await dialog.getByText('Show on chart').click()
  await expect(dialog.locator('.change')).toHaveText('−82.63%')
  await expect(dialog.locator('.price strong')).toContainText('$3.10')
  await page.goto('./?q=LPSN#GETY')
  await expect(page.getByRole('dialog', { name: 'Getty Images details' }).getByText('Show on chart')).toBeVisible()
})

test('a Worker-confirmed exit uses the last close and disappears from the live count and CSV', async ({ page }) => {
  const { ticker, name } = active[0]
  const quotes = prices[ticker]
  const removed = {
    archive: {
      exchange: 'Nasdaq', lastClose: quotes.at(-1)![0], summary: 'Last confirmed exchange session.',
      filing: 'https://www.sec.gov/', prices: 'https://stockanalysis.com/',
    },
    quotes,
  }
  const remaining = { ...prices }
  delete remaining[ticker]
  await page.route('**/prices.json', (route) =>
    route.fulfill({ json: { prices: remaining, retired: { [ticker]: removed } } }),
  )
  await page.goto('./')
  await expect(page.locator('#companies .stock')).toHaveCount(active.length - 1)
  await expect(page.locator('#former')).toContainText(name)
  await page.getByRole('button', { name: 'Methodology', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText((active.length - 1) + ' of ' + (listed.length - 1))
  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Export CSV' }).click()
  expect(await readFile(await (await download).path(), 'utf8')).not.toContain('"' + ticker + '"')
})

test('screening queue separates research leads from published companies', async ({ page }) => {
  await page.route('**/review.json', route => route.fulfill({ json: {
    size: 1200, checked: 30, errors: 1, pending: ['TEST'], archive: [],
    updated: '2026-12-30T12:00:00Z', asOf: '2026-12-29', sources: {},
    candidates: [{
      ticker: 'XYZ', name: '<img>Example', checked: '2026-12-30', lastClose: '2026-12-29',
      threeYear: -45, downDays: 100,
      events: [
        {from:'2025-01-10', to:'2025-01-13', move:-10, since:-35, filing: {
          date: '2025-01-10', url: 'https://www.sec.gov/', form: '8-K', phrase: 'AI competition',
        }},
        {from:'2024-01-16', to:'2024-01-17', move:-20, since:-50},
      ],
    }],
  }}))
  await page.goto('./#methodology')
  await page.getByRole('link', { name: 'Live screening' }).click()
  await expect(page.locator('#matches')).toContainText('AI competition')
  await expect(page.locator('#prices')).toContainText('−20.00%')
  await expect(page.locator('article img')).toHaveCount(0)
  await page.setViewportSize({ width: 320, height: 720 })
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})
