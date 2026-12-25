/* eslint-disable @typescript-eslint/no-var-requires -- Uses the host-provided Playwright runtime. */
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:5179'
const user = { id: 900004, email: 'ecommerce-tab@example.invalid', username: 'Studio', role: 'user', status: 'active', balance: 100, concurrency: 5, allowed_groups: [7] }
const model = { id: '7:gpt-image-2', group_id: 7, group_name: 'Images', model: 'gpt-image-2', label: 'GPT Image 2', protocol: 'images', sizes: ['1024x1024'], qualities: ['auto'], max_images: 1, max_references: 3, pricing: { currency: 'USD', mode: 'image', image_price_1k: 0.03 } }
;(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' })
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'zh-CN' })
    await context.addInitScript(user => {
      localStorage.setItem('auth_token', `fixture.${btoa(JSON.stringify({ user_id: user.id }))}.fixture`)
      localStorage.setItem('auth_user', JSON.stringify(user))
      localStorage.setItem('sub2api_locale', 'zh')
      localStorage.setItem(`user_guide_${user.id}_user_v4_interactive`, 'true')
    }, user)
    let generationCalls = 0
    await context.route('**/setup/status', route => route.fulfill({
      contentType: 'application/json', body: JSON.stringify({ code: 0, data: { needs_setup: false } })
    }))
    await context.route('**/api/v1/**', async route => {
      const path = new URL(route.request().url()).pathname
      let data = []
      if (path.endsWith('/auth/me')) data = user
      else if (path.endsWith('/settings/public')) data = { site_name: 'Sub2API', custom_menu_items: [], backend_mode_enabled: false }
      else if (path.endsWith('/image-studio/catalog')) data = { enabled: true, models: [model] }
      else if (path.endsWith('/image-studio/generate')) generationCalls++
      else if (path.endsWith('/subscriptions/summary')) data = { subscriptions: [], total: 0 }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ code: 0, data }) })
    })
    const page = await context.newPage()
    await page.goto(`${base}/image-studio?tab=ecommerce`)
    const tabs = page.locator('[data-studio-tab]')
    await tabs.first().waitFor()
    assert.deepEqual(await tabs.evaluateAll(nodes => nodes.map(node => node.textContent.trim())), ['图片创作', '电商创作', '视频创作'])
    assert.equal(new URL(page.url()).searchParams.get('tab'), 'ecommerce')
    await page.getByRole('tabpanel', { name: '电商创作' }).waitFor()
    assert.equal(await page.locator('#studio-panel-image').isVisible(), false)
    const catalog = page.locator('[data-ecommerce-skill-catalog]')
    assert.equal(await catalog.locator('[data-scene-id]').count(), 25)
    assert.equal(await catalog.locator('[data-variant-id]').count(), 88)
    await catalog.getByRole('button', { name: '商品品类' }).click()
    await page.getByRole('option', { name: '数码' }).click()
    assert.ok(await catalog.getByText('推荐品类：数码').count() > 0)
    await page.setViewportSize({ width: 1440, height: 900 })
    await catalog.locator('aside').waitFor()
    await catalog.locator('[data-variant-id="white-background-style-1"]').click()
    await catalog.getByRole('button', { name: '选择' }).first().click()
    assert.ok(await catalog.getByText('提示词草稿').count() > 0)
    await catalog.getByRole('tab', { name: /技能库/ }).click()
    assert.equal(await catalog.locator('[data-skill-id]').count(), 12)
    await catalog.getByRole('tab', { name: /场景模板/ }).click()
    await page.reload()
    assert.equal(await catalog.locator('[data-variant-id="white-background-style-1"]').getAttribute('aria-pressed'), 'true')
    assert.equal(generationCalls, 0)
    await page.setViewportSize({ width: 375, height: 800 })
    await catalog.locator('aside').waitFor({ state: 'detached' })
    await catalog.locator('[data-variant-id="white-background-style-1"]').click()
    await page.getByRole('dialog').getByText('提示词草稿', { exact: true }).waitFor()
    await page.keyboard.press('Escape')
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    await catalog.getByRole('button', { name: '选择', exact: true }).first().click()
    assert.equal(await page.getByRole('dialog').count(), 0)
    await catalog.getByRole('button', { name: '已选样式（2）' }).click()
    await page.getByRole('dialog').getByText('已选样式（2）').waitFor()
    await page.keyboard.press('Escape')
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    const fullscreen = page.getByRole('button', { name: /全屏/ })
    await fullscreen.click()
    assert.equal(await fullscreen.getAttribute('aria-pressed'), 'true')
    await page.keyboard.press('Escape')
    assert.equal(await fullscreen.getAttribute('aria-pressed'), 'false')
    await page.getByRole('tab', { name: '电商创作' }).focus()
    await page.keyboard.press('ArrowRight')
    assert.equal(await tabs.nth(2).getAttribute('aria-selected'), 'true')
    await tabs.nth(2).focus()
    await page.keyboard.press('Home')
    assert.equal(await tabs.first().getAttribute('aria-selected'), 'true')
    await page.getByRole('tab', { name: '视频创作' }).click()
    await page.waitForURL('**/image-studio?tab=video')
    await page.reload()
    assert.equal(await page.getByRole('tab', { name: '视频创作' }).getAttribute('aria-selected'), 'true')
    assert.equal(generationCalls, 0)
    await page.setViewportSize({ width: 320, height: 700 })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    console.log(JSON.stringify({ userTabOrder: ['image', 'ecommerce', 'video'], deepLinkAndRefresh: true, keyboardNavigation: true, narrowViewport: true, generationCalls }))
    await context.close()
  } finally { await browser.close() }
})().catch(error => { console.error(error); process.exitCode = 1 })
