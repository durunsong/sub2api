/* eslint-disable @typescript-eslint/no-var-requires -- Uses the host Playwright runtime. */
const assert = require('node:assert/strict')
const { chromium } = require('playwright')

// Run against a local Vite server, with real AppLayout/router and fixture API responses.
const base = process.env.GUIDE_READER_TEST_URL || 'http://127.0.0.1:5187'
const guide = { id: 'intro', slug: 'getting-started', title: 'Getting started', category: 'Basics', sort_order: 1 }
const imageGuide = { id: 'images', slug: 'image-steps', title: 'Screenshot instructions', category: 'Basics', sort_order: 2 }
const imageContent = '## Open the menu\n\n| Steps | Description |\n| --- | --- |\n| ![First view](/guide-test-image.svg)<br>![Second view](/guide-test-image.svg) | **Choose a menu**<br>Then confirm the selection. |'
const longText = 'unbreakable'.repeat(35)
const content = [
  '## Install {#claude-code}', 'Install instructions.',
  '## Section', '```txt\n' + longText + '\n```',
  '| ' + Array(18).fill('Column').join(' | ') + ' |\n| ' + Array(18).fill('---').join(' | ') + ' |',
  ...Array.from({ length: 35 }, (_, i) => `### ${i + 1}. ${longText}\n\nRead this paragraph.`),
  '## Section', ...Array(32).fill('Further instructions.'),
].join('\n\n')

async function run() {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' })
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'] })
    const user = { id: 984001, role: 'user', username: 'Reader', email: 'reader@example.invalid', status: 'active' }
    await context.addInitScript(user => {
      localStorage.setItem('auth_token', 'guide-test-token')
      localStorage.setItem('auth_user', JSON.stringify(user))
      localStorage.setItem('sub2api_locale', 'en')
      localStorage.setItem(`user_guide_${user.id}_user_v4_interactive`, 'true')
    }, user)
    await context.route('**/api/v1/**', async route => {
      const path = new URL(route.request().url()).pathname
      const fixtures = {
        '/auth/me': user, '/settings/public': { site_name: 'Example', custom_menu_items: [] },
        '/subscriptions/summary': { subscriptions: [], total: 0 }, '/guides': [guide, imageGuide], '/guides/search': [{ ...guide, snippet: 'Read this paragraph.' }], '/guides/intro': { ...guide, content }, '/guides/images': { ...imageGuide, content: imageContent },
      }
      await route.fulfill({ json: { code: 0, data: fixtures[path.replace('/api/v1', '')] ?? [] } })
    })
    await context.route('**/guide-test-image.svg', route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="700"><rect width="1200" height="700" fill="#ccfbf1"/></svg>' }))
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', err => errors.push(err.message))
    const toc = page.getByRole('navigation', { name: 'On this page' })
    const body = page.locator('article .markdown-body')
    const atHeading = id => page.waitForFunction(id => {
      const el = document.getElementById(id)
      return el && Math.abs(el.getBoundingClientRect().top - parseFloat(getComputedStyle(el).scrollMarginTop)) < 3
    }, id)
    await page.goto(`${base}/guides/intro`)
    await page.waitForURL('**/guides/getting-started')
    const copyButton = page.locator('.guide-code-copy').first()
    await copyButton.focus()
    await page.keyboard.press('Enter')
    await page.waitForFunction(() => document.querySelector('.guide-code-copy')?.textContent === 'Copied')
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), longText + '\n', 'Copies the exact code using the keyboard')
    await page.locator('#claude-code .guide-heading-link').click()
    await atHeading('claude-code')
    await page.locator('#claude-code .guide-heading-link').click()
    await page.waitForTimeout(350) // Allow duplicate-navigation scrolling to settle.
    await atHeading('claude-code')
    await page.locator('#claude-code .guide-heading-copy').click()
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), `${base}/guides/getting-started#claude-code`)
    await page.getByRole('button', { name: 'Copy article link', exact: true }).click()
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), `${base}/guides/getting-started`)
    await page.goto(`${base}/guides/intro#section-2`)
    await atHeading('section-2')
    const rail = await toc.boundingBox()
    const text = await body.boundingBox()
    assert.ok(rail.x >= text.x + text.width && text.width >= 560, 'Wide layout keeps a readable column beside its right rail')
    assert.equal(await toc.evaluate(el => getComputedStyle(el).position), 'sticky')
    assert.ok(rail.y > 0 && rail.y + rail.height <= 800, 'Long outline fits below the sticky app header')
    assert.ok(await toc.evaluate(el => el.scrollHeight > el.clientHeight), 'Long rail scrolls independently')
    await toc.getByRole('link', { name: 'Section', exact: true }).first().click()
    await atHeading('section'); await page.goBack(); await atHeading('section-2'); await page.goForward(); await atHeading('section')

    const fullscreen = page.getByTestId('guide-fullscreen')
    const normalWidth = (await body.boundingBox()).width
    await fullscreen.click()
    assert.equal(await fullscreen.getAttribute('aria-pressed'), 'true')
    assert.ok((await body.boundingBox()).width > normalWidth, 'Fullscreen gives the article more room')
    assert.ok(await page.locator('#section').evaluate(el => Math.abs(el.getBoundingClientRect().top - parseFloat(getComputedStyle(el).scrollMarginTop)) < 3), 'Fullscreen preserves the paragraph below its toolbar')
    await page.keyboard.press('Escape')
    assert.equal(await fullscreen.getAttribute('aria-pressed'), 'false')
    assert.ok(await fullscreen.evaluate(el => el === document.activeElement), 'Exit restores toggle focus')
    await fullscreen.click(); await fullscreen.click()
    assert.equal(await fullscreen.getAttribute('aria-pressed'), 'false')

    for (const width of [1024, 768, 375, 320]) {
      await page.setViewportSize({ width, height: 740 })
      await toc.getByRole('button').waitFor()
      assert.equal(await toc.getByRole('button').getAttribute('aria-expanded'), 'false')
      assert.ok(!await toc.getByRole('link').first().isVisible())
      assert.ok((await toc.boundingBox()).y < (await body.boundingBox()).y, 'Compact outline precedes the body')
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Page overflows at ${width}px`)
    }
    await toc.getByRole('button').click()
    await toc.getByRole('link', { name: 'Section', exact: true }).last().click()
    await atHeading('section-2')
    await page.reload(); await atHeading('section-2')
    await page.getByRole('button', { name: 'Back to top' }).click()
    await page.waitForFunction(() => window.scrollY < 2 && !location.hash)
    assert.equal(await page.getByRole('button', { name: 'Back to top' }).count(), 0)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`${base}/guides/images`)
    const table = page.locator('.guide-steps')
    await table.waitFor()
    const cells = table.locator('tbody td')
    const left = await cells.nth(0).boundingBox(), right = await cells.nth(1).boundingBox()
    assert.ok(right.x >= left.x + left.width - 1 && left.width > right.width * 2, 'Screenshots get the wider left column')
    assert.ok((await body.boundingBox()).width > 800, 'Screenshot guides use the full article width')
    const pictures = table.getByRole('button')
    assert.equal(await pictures.count(), 2)
    assert.ok((await pictures.nth(1).boundingBox()).y > (await pictures.nth(0).boundingBox()).y, 'Multiple pictures keep their order')
    await fullscreen.click()
    await pictures.first().focus()
    await page.keyboard.press('Space')
    const dialog = page.getByRole('dialog')
    await dialog.waitFor()
    const close = dialog.getByRole('button', { name: 'Close image' })
    await page.keyboard.press('Tab')
    assert.ok(await close.evaluate(e => e === document.activeElement), 'Preview traps focus')
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    assert.equal(await fullscreen.getAttribute('aria-pressed'), 'true', 'Image Escape keeps full-screen reading')
    await page.keyboard.press('Escape')
    assert.equal(await fullscreen.getAttribute('aria-pressed'), 'false')
    await pictures.first().focus()
    assert.ok(await pictures.first().evaluate(e => e === document.activeElement), 'Closing restores image focus')
    for (const width of [768, 375, 320]) {
      await page.setViewportSize({ width, height: 740 })
      const screenshotCell = await cells.nth(0).boundingBox(), descriptionCell = await cells.nth(1).boundingBox()
      assert.ok(descriptionCell.y >= screenshotCell.y + screenshotCell.height - 1, 'Narrow layouts put instructions below the screenshots')
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Screenshot page overflows at ${width}px`)
    }
    await page.setViewportSize({ width: 1440, height: 900 })
    await fullscreen.click()
    const search = page.getByRole('combobox')
    await search.fill('Read')
    await page.getByRole('option').first().waitFor()
    await page.keyboard.press('Escape')
    assert.equal(await fullscreen.getAttribute('aria-pressed'), 'true', 'Search Escape keeps full-screen reading')
    await page.keyboard.press('Escape')
    assert.equal(await fullscreen.getAttribute('aria-pressed'), 'false')
    await search.fill('paragraph')
    await page.getByRole('option').first().click()
    await page.waitForURL('**/guides/getting-started')
    await body.locator('mark').first().waitFor()
    if (process.env.GUIDE_READER_SCREENSHOTS) {
      const fs = require('node:fs')
      fs.mkdirSync(process.env.GUIDE_READER_SCREENSHOTS, { recursive: true })
      await page.goto(`${base}/guides/getting-started#claude-code`)
      await atHeading('claude-code')
      await page.screenshot({ path: `${process.env.GUIDE_READER_SCREENSHOTS}/desktop.png` })
      await fullscreen.click()
      await page.screenshot({ path: `${process.env.GUIDE_READER_SCREENSHOTS}/fullscreen.png` })
      await page.setViewportSize({ width: 375, height: 812 })
      await page.screenshot({ path: `${process.env.GUIDE_READER_SCREENSHOTS}/mobile.png` })
    }
    assert.deepEqual(errors, [])
    console.log('Chrome passed: readable routes, legacy redirects, stable/custom links, copy links, full-screen controls/Escape, search and dialog priority, screenshot columns, mobile stacking, image preview/focus,  right rail, readable body, mobile disclosure, 4 compact widths, long content and section history.')
  } finally {
    await browser.close()
  }
}
run().catch(err => { console.error(err); process.exitCode = 1 })
