/* eslint-disable @typescript-eslint/no-var-requires -- Uses the host Playwright bundle via NODE_PATH. */
// Real purchase route and components; all HTTP data is deterministic and no orders are submitted.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { chromium } = require('playwright')
const base = process.env.PURCHASE_TEST_URL || 'http://127.0.0.1:5186'
const output = process.env.PURCHASE_SCREENSHOT_DIR || '/tmp/sub2api-subscription-layout'
const user = { id: 900007, email: 'purchase@example.invalid', username: 'Preview', role: 'user', status: 'active', balance: 100, concurrency: 5 }
const tokenQuota = { enabled: true, total_tokens: 1020000000, base_model: 'base', model_multipliers: { base: 1, flash: 4, pro: 0.5, 'long-model-name-for-wrapping-verification': 2 } }
const names = ['国模订阅--10亿token(kimi-k3.1-pro/qwen4-max)', 'GLM-5.4--10亿企业订阅', 'codex 周卡-100刀/天', 'Gemini-月卡-1000刀', 'codex--3月卡-10000刀(量超大)', 'codex 周卡-200刀/天']
const plans = names.map((name, i) => ({
  id: i + 1, group_id: i + 1, name, description: i === 0 ? '可用模型：kimi-k3.1-pro / qwen4-max / deepseek / glm；完整的模型说明用于验证长内容在不同宽度下的换行。' : i === 1 ? '企业订阅高速 GLM，多模型共享额度。' : '支持编程工具 Cursor / Codex，套餐模型与额度以实际配置为准。',
  price: [218, 270, 28, 280, 519, 55][i], original_price: [2570, 2000, 125, 2340, 1700, 199][i], currency: 'USD',
  validity_days: [30, 30, 7, 30, 90, 7][i], validity_unit: 'day', rate_multiplier: 1,
  daily_limit_usd: i < 2 ? null : 100, weekly_limit_usd: i < 2 ? null : 700, monthly_limit_usd: null,
  features: [], group_platform: i < 2 ? 'zhipu' : i === 3 ? 'gemini' : 'openai', sort_order: i, for_sale: true, group_name: name,
  ...(i < 2 ? { token_quota: tokenQuota } : {}),
}))
const settings = { site_name: '21API', site_logo: '', backend_mode_enabled: false, custom_menu_items: [], payment_enabled: true, subscription_enabled: true }
const checkout = { methods: { alipay: { daily_limit: 0, daily_used: 0, daily_remaining: 0, single_min: 0, single_max: 0, fee_rate: 0, available: true } }, global_min: 0, global_max: 0, plans, balance_disabled: false, balance_recharge_multiplier: 1, subscription_usd_to_cny_rate: 0, recharge_fee_rate: 0, help_text: '', help_image_url: '', stripe_publishable_key: '' }

;(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' })
  try {
    const context = await browser.newContext({ viewport: { width: 1512, height: 1100 }, locale: 'zh-CN' })
    await context.addInitScript(({ user, settings }) => {
      localStorage.setItem('auth_token', 'layout-test-token')
      localStorage.setItem('auth_user', JSON.stringify(user))
      localStorage.setItem('sub2api_locale', 'zh')
      localStorage.setItem(`user_guide_${user.id}_user_v4_interactive`, 'true')
      window.__APP_CONFIG__ = settings
    }, { user, settings })
    const writes = [], errors = []
    await context.route('**/api/v1/**', async route => {
      const req = route.request(), url = new URL(req.url())
      if (req.method() !== 'GET') writes.push(url.pathname)
      let data = []
      if (url.pathname.endsWith('/auth/me')) data = user
      else if (url.pathname.endsWith('/settings/public')) data = settings
      else if (url.pathname.endsWith('/payment/checkout-info')) data = checkout
      else if (url.pathname.endsWith('/subscriptions/summary')) data = { subscriptions: [], total: 0 }
      else if (url.pathname.includes('/version')) data = { version: '0.2.27' }
      await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ code: 0, data }) })
    })
    const page = await context.newPage()
    page.on('pageerror', e => errors.push(e.message))
    const catalog = () => page.locator('[data-test="subscription-plan-catalog"]')
    const cards = () => catalog().locator(':scope > div')
    const inspect = async () => {
      return catalog().evaluate(el => {
        const items = [...el.children].map(item => {
          const r = item.getBoundingClientRect()
          return { x: r.x, y: r.y, right: r.right, bottom: r.bottom, width: r.width }
        })
        const overlaps = []
        items.forEach((a, i) => items.slice(i + 1).forEach((b, j) => {
          if (a.x < b.right - 1 && a.right > b.x + 1 && a.y < b.bottom - 1 && a.bottom > b.y + 1) overlaps.push([i, i + j + 1])
        }))
        return { items, overlaps, columns: getComputedStyle(el).gridTemplateColumns.split(' ').length, overflow: document.documentElement.scrollWidth > innerWidth, bottom: el.getBoundingClientRect().bottom }
      })
    }
    const verifyLayout = async (count = 6) => {
      await cards().first().waitFor()
      await page.waitForFunction(() => {
        const el = document.querySelector('[data-test="subscription-plan-catalog"]')
        return el?.firstElementChild?.style.position === 'absolute'
      })
      await page.waitForTimeout(120)
      const result = await inspect()
      assert.equal(result.items.length, count)
      assert.deepEqual(result.overlaps, [])
      assert.equal(result.overflow, false)
      assert.ok(Math.abs(result.bottom - Math.max(...result.items.map(i => i.bottom))) <= 1, 'container encloses every card')
      const columns = new Map()
      for (const item of result.items) {
        const key = Math.round(item.x)
        if (!columns.has(key)) columns.set(key, [])
        columns.get(key).push(item)
      }
      for (const column of columns.values()) {
        column.sort((a, b) => a.y - b.y)
        for (let i = 1; i < column.length; i++) assert.ok(Math.abs(column[i].y - column[i - 1].bottom - 16) <= 1, 'column gaps stay 16px')
      }
      return result
    }
    await page.goto(`${base}/purchase?tab=subscription`)
    await page.getByRole('heading', { name: names[0], exact: true }).waitFor()
    // Also works against the pre-change route, so RED proves the visual regression.
    const padding = await page.getByRole('heading', { name: names[0], exact: true }).evaluate(el => getComputedStyle(el.parentElement.parentElement).paddingTop)
    assert.equal(padding, '18px', 'purchase cards use compact padding')
    assert.equal(await page.getByRole('heading', { name: names[0], exact: true }).evaluate(el => getComputedStyle(el).fontSize), '18px')
    assert.equal(await cards().first().getByText('218', { exact: true }).evaluate(el => getComputedStyle(el).fontSize), '32px')
    const initial = await verifyLayout()
    assert.equal(initial.columns, 3)
    assert.ok(initial.items[3].y < Math.max(...initial.items.slice(0, 3).map(i => i.bottom)) + 15, 'next plan fills the short column')
    assert.deepEqual(await catalog().locator('h3').allTextContents(), names)
    const disclosures = catalog().locator('details')
    await disclosures.first().locator('summary').click()
    const expanded = await verifyLayout()
    assert.ok(expanded.items[0].bottom > initial.items[0].bottom)
    await disclosures.nth(1).locator('summary').click()
    await verifyLayout()
    await disclosures.first().locator('summary').click()
    await disclosures.nth(1).locator('summary').click()
    await verifyLayout()

    // Tab order stays DOM order even when columns have uneven heights.
    await cards().first().locator('button').focus()
    await page.keyboard.press('Tab')
    assert.equal(await cards().nth(1).locator('summary').evaluate(el => el === document.activeElement), true)
    for (const width of [1280, 1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 1000 })
      const result = await verifyLayout()
      assert.equal(result.columns, width >= 1280 ? 3 : width >= 768 ? 2 : 1)
    }
    await page.setViewportSize({ width: 1512, height: 1100 })
    await page.getByRole('button', { name: 'Gemini Ultra', exact: true }).click()
    await verifyLayout(1)
    await page.getByRole('button', { name: '全部', exact: true }).click()
    await verifyLayout()
    await page.getByRole('button', { name: '永久有效 · Token 套餐', exact: true }).click()
    await verifyLayout(2)
    await page.getByRole('button', { name: '全部', exact: true }).click()
    await verifyLayout()
    await page.getByRole('button', { name: '收起', exact: true }).click()
    await page.waitForTimeout(350)
    const collapsedSidebar = await verifyLayout()
    assert.ok(collapsedSidebar.items[0].width > initial.items[0].width, 'sidebar collapse expands cards')
    await page.getByRole('button', { name: '展开', exact: true }).click()
    await page.waitForTimeout(350)
    await verifyLayout()
    checkout.plans = []
    await page.reload()
    await page.getByText('暂无可用订阅套餐', { exact: true }).waitFor()
    assert.equal(await catalog().count(), 0, 'empty checkout has no stale masonry container')
    checkout.plans = plans
    await page.reload()
    await verifyLayout()
    fs.mkdirSync(output, { recursive: true })
    await page.screenshot({ path: `${output}/desktop.png`, fullPage: true })
    await page.evaluate(() => document.documentElement.classList.add('dark'))
    await verifyLayout()
    await page.screenshot({ path: `${output}/dark.png`, fullPage: true })
    await page.evaluate(() => document.documentElement.classList.remove('dark'))
    await page.setViewportSize({ width: 390, height: 1000 })
    await verifyLayout()
    await page.screenshot({ path: `${output}/mobile.png`, fullPage: true })
    await cards().nth(2).locator('button').click()
    await page.waitForTimeout(120)
    assert.equal(await catalog().count(), 0, 'selection enters the existing confirmation step')
    assert.ok((await page.locator('body').innerText()).includes(names[2]))
    checkout.plans = [plans[2], { ...plans[5], group_id: plans[2].group_id }]
    await page.goto(`${base}/purchase?tab=subscription&group=${plans[2].group_id}`)
    const renewal = page.locator('.fixed.inset-0.z-50').filter({ has: page.getByRole('heading', { name: names[2], exact: true }) })
    const renewalTitle = renewal.getByRole('heading', { name: names[2], exact: true })
    await renewalTitle.waitFor()
    assert.equal(await renewalTitle.evaluate(el => getComputedStyle(el).fontSize), '20px', 'renewal title retains default sizing')
    assert.equal(await renewalTitle.evaluate(el => getComputedStyle(el.parentElement.parentElement).paddingTop), '24px', 'renewal padding remains unchanged')
    assert.equal(await renewal.getByText('28', { exact: true }).evaluate(el => getComputedStyle(el).fontSize), '36px', 'renewal price remains unchanged')
    assert.deepEqual(writes, [], 'layout and selection never create an order')
    assert.deepEqual(errors, [], 'no runtime or ResizeObserver loop errors')
    console.log('PASS: compact/default sizing; shortest-column gaps; expansion; DOM/focus order; 6 widths; filters; sidebar; empty/reload; dark/mobile; selection/renewal; no writes/errors')
  } finally { await browser.close() }
})().catch(error => { console.error(error); process.exitCode = 1 })
