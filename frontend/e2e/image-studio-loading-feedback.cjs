/* eslint-disable @typescript-eslint/no-var-requires -- Uses the host-provided Playwright runtime. */
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:5179'
const user = { id: 900005, email: 'loading@example.invalid', username: 'Studio', role: 'user', status: 'active', balance: 100, concurrency: 5, allowed_groups: [7] }
const model = { id: '7:gpt-image-2', group_id: 7, group_name: 'Images', model: 'gpt-image-2', label: 'GPT Image 2', protocol: 'images', sizes: ['1024x1024'], qualities: ['auto'], max_images: 1, max_references: 3, pricing: { currency: 'USD', mode: 'image', image_price_1k: 0.03 } }
;(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' })
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'zh-CN' })
    await context.addInitScript(user => {
      localStorage.setItem('auth_token', `fixture.${btoa(JSON.stringify({ user_id: user.id }))}.fixture`)
      localStorage.setItem('auth_user', JSON.stringify(user))
      localStorage.setItem('sub2api_locale', 'zh')
      localStorage.setItem(`user_guide_${user.id}_user_v4_interactive`, 'true')
    }, user)
    let generationCalls = 0
    await context.route('**/api/v1/**', async route => {
      const path = new URL(route.request().url()).pathname
      let data = []
      if (path.endsWith('/auth/me')) data = user
      else if (path.endsWith('/settings/public')) data = { site_name: 'Sub2API', custom_menu_items: [], backend_mode_enabled: false }
      else if (path.endsWith('/image-studio/catalog')) data = { enabled: true, models: [model] }
      else if (path.endsWith('/image-studio/generate')) {
        generationCalls++
        data = { images: [{ b64_json: 'bm90LWltYWdlLWJ5dGVz', mime_type: 'image/png' }] }
      } else if (path.endsWith('/subscriptions/summary')) data = { subscriptions: [], total: 0 }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ code: 0, data }) })
    })
    const page = await context.newPage()
    await page.goto(`${base}/image-studio`)
    await page.getByRole('tab', { name: '图片创作', exact: true }).waitFor()
    await page.locator('#studio-prompt').fill('local image failure fixture')
    await page.getByRole('button', { name: '开始生成', exact: true }).last().click()
    const failed = page.locator('[data-image-error="true"]')
    await failed.waitFor()
    await failed.getByRole('button', { name: '重试' }).click()
    await failed.waitFor()
    assert.equal(generationCalls, 1)
    console.log(JSON.stringify({ realUserRoute: '/image-studio', failedLocalImageRetry: true, generationCalls }))
    await context.close()
  } finally { await browser.close() }
})().catch(error => { console.error(error); process.exitCode = 1 })
