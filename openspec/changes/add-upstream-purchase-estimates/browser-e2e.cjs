// Optional acceptance runner; does not add a product dependency on Playwright.
const assert = require('node:assert/strict')
const { chromium } = require('playwright')

async function run() {
  assert.equal(process.env.UPSTREAM_E2E_ISOLATED, '1')
  const url = new URL(process.env.UPSTREAM_E2E_VUE_URL)
  assert.equal(url.hostname, '127.0.0.1')
  assert.equal(url.protocol, 'http:')
  const tag = process.env.UPSTREAM_E2E_FIXTURE
  assert.match(tag, /^e2e-[\da-f]{8}$/)
  const password = process.env.UPSTREAM_E2E_PASSWORD
  assert(password)
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const admin = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1440, height: 960 } })
    admin.setDefaultTimeout(12000)
    async function login(page, email) {
      await page.goto(new URL('/admin/accounts', url).href)
      await page.locator('input[type=email]').first().fill(email)
      await page.locator('input[type=password]').first().fill(password)
      await page.locator('button[type=submit]').first().click()
      await page.waitForURL((target) => target.pathname !== '/login')
    }
    await login(admin, 'upstream@example.test')
    const loc = (q) => admin.locator(q)
    const btn = (name) => admin.getByRole('button', { name, exact: true })
    const text = (value) => admin.getByText(value, { exact: true })
    const visible = async (value) => text(value).first().waitFor()
    const tour = loc('.driver-popover-close-btn')
    await tour.waitFor({ timeout: 4500 }).catch(() => {})
    if (await tour.isVisible()) await tour.click({ force: true })
    await tour.waitFor({ state: 'hidden' })
    await admin.getByPlaceholder('搜索账号...').fill(tag)
    await admin.getByText(`${tag}-YF-01`, { exact: true }).first().waitFor()
    const link = loc('a[href="/admin/upstreams"]')
    assert.equal(await link.count(), 1)
    await link.click()
    const supplier = loc('[data-supplier]')
    await supplier.selectOption({ label: `${tag}-云帆聚合` })
    await visible('482,000,000')
    await admin.getByRole('button', { name: /^请求量\s*15$/ }).click()
    await visible('用量趋势 · 请求量')
    await admin.getByRole('button', { name: /^总 Token\s*482,000,000$/ }).click()
    for (const n of ['270,000,000', '138,000,000', '74,000,000']) {
      assert((await loc('body').innerText()).includes(n))
    }
    const expand = loc('[data-expand]').first()
    await expand.focus()
    await admin.keyboard.press('Enter')
    const matrix = loc('[data-matrix]')
    await matrix.waitFor()
    for (const value of [
      '218,000,000',
      '172,000,000',
      '92,000,000',
      '168,000,000',
      '102,000,000',
      '114,000,000',
      '24,000,000',
      '74,000,000'
    ]) {
      assert((await matrix.innerText()).includes(value))
    }
    await admin.setViewportSize({ width: 390, height: 844 })
    await admin.waitForFunction(() => document.body.scrollWidth <= innerWidth + 1)
    await admin.setViewportSize({ width: 1440, height: 960 })
    await loc('[data-drill]').click()
    await loc('[data-vendor="Anthropic"]').click()
    await visible('138,000,000')
    await loc('input[type=search]').fill('sonnet')
    await visible('114,000,000')
    await btn('展开 claude-sonnet-4.6').click()
    for (const value of ['40,000,000', '50,000,000', '24,000,000']) await visible(value)
    await loc('input[type=search]').fill('')
    await loc('[data-group="account"]').click()
    await visible('52,000,000')
    await loc('[data-vendor="Anthropic"]').click()
    await visible('218,000,000')
    console.log('PASS sidebar, 15 matrix cells, 390px, 482M/138M/114M and source drilldown')

    const pager = await supplier
      .locator('option')
      .filter({ hasText: `${tag}-race-` })
      .innerText()
    await supplier.selectOption({ label: pager })
    await loc('[data-group="model"]').click()
    await admin.getByRole('button', { name: '展开 pager-model-27' }).waitFor()
    await loc('[data-next]').click()
    await admin.getByRole('button', { name: '展开 pager-model-01' }).waitFor()
    assert((await loc('tfoot').first().innerText()).includes('378'))
    console.log('PASS request trend metric and stable full totals across pages')

    // The isolated Go E2E has already written 2697 credits using the usage log repository.
    await loc('[data-group="supplier"]').click()
    await supplier.selectOption({ label: `${tag}-cost` })
    const editor = loc('#supplier-editor')
    const edit = async () => btn('编辑').first().click()
    const draft = async (paid, amount, rate) => {
      await loc('[data-paid]').fill(paid)
      await loc('[data-points]').fill('5000')
      await loc('[data-unit]').check()
      await loc('[data-quote]').getByText(rate, { exact: true }).waitFor()
      assert((await loc('[data-quote]').innerText()).includes(amount))
    }
    const save = async () => {
      await btn('保存').click()
      await editor.waitFor({ state: 'hidden' })
    }
    await edit()
    await draft('2900', '1564.26', '0.5800')
    await save()
    await visible('¥1564.26')
    if (process.env.UPSTREAM_E2E_SCREENSHOT)
      await loc('main').screenshot({ path: process.env.UPSTREAM_E2E_SCREENSHOT })
    await admin.reload()
    await supplier.selectOption({ label: `${tag}-cost` })
    await visible('¥1564.26')
    await edit()
    await draft('2500', '1348.50', '0.5000')
    await btn('取消').click()
    await visible('¥1564.26')
    await edit()
    await draft('2500', '1348.50', '0.5000')
    await save()
    await visible('¥1348.50')
    await edit()
    await loc('[data-paid]').fill('-1')
    assert(await btn('保存').isDisabled())
    await draft('0', '0.00', '0.0000')
    await save()
    await visible('¥0.00')
    await edit()
    await loc('[data-clear-purchase]').click()
    await save()
    await visible('未填写采购价')
    await edit()
    await loc('[data-paid]').fill('2500')
    await loc('[data-points]').fill('5000')
    await save()
    await visible('缺少可信消耗点数')
    await edit()
    await admin.getByRole('searchbox', { name: '搜索账号名称或 ID' }).fill(`${tag}-YF-05`)
    await editor
      .locator('label')
      .filter({ hasText: `${tag}-YF-05` })
      .getByRole('checkbox')
      .check()
    await draft('2500', '1348.50', '0.5000')
    await save()
    await visible('¥1348.50 · 部分覆盖 (缺少可信消耗点数)')
    await admin.getByText('深色模式', { exact: true }).first().click()
    await admin.waitForFunction(() => document.documentElement.classList.contains('dark'))
    console.log(
      'PASS persisted 1564.26 then 1348.50, draft cancel, invalid price, zero, clear, missing evidence, partial coverage, dark mode'
    )

    const regular = await browser.newPage({ locale: 'zh-CN' })
    await login(regular, 'regular@example.test')
    await regular.goto(new URL('/admin/upstreams', url).href)
    await regular.waitForURL((target) => target.pathname !== '/admin/upstreams')
    assert.equal(await regular.locator('a[href="/admin/upstreams"]').count(), 0)
    console.log('PASS ordinary user cannot open upstream page')
  } finally {
    await browser.close()
  }
}
run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
