/* eslint-disable @typescript-eslint/no-var-requires -- Uses the host-provided Playwright runtime. */
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:5179'
const user = { id: 900006, email: 'projects@example.invalid', username: 'Studio', role: 'user', status: 'active', balance: 100, concurrency: 5, allowed_groups: [7] }
const model = { id: '7:gpt-image-2', group_id: 7, group_name: 'Images', model: 'gpt-image-2', label: 'GPT Image 2', protocol: 'images', sizes: ['1024x1024'], qualities: ['auto'], max_images: 1, max_references: 3, pricing: { currency: 'USD', mode: 'image', image_price_1k: 0.03 } }
;(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' })
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'zh-CN', acceptDownloads: true })
    await context.addInitScript(user => {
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
      if (path.endsWith('/auth/me')) { const token = route.request().headers().authorization.split('.')[1]; data = JSON.parse(Buffer.from(token, 'base64').toString()); data = { ...user, id: data.user_id, email: data.user_id === user.id ? user.email : 'other-projects@example.invalid' } }
      else if (path.endsWith('/settings/public')) data = { site_name: 'Sub2API', custom_menu_items: [], backend_mode_enabled: false }
      else if (path.endsWith('/image-studio/catalog')) data = { enabled: true, models: [model] }
      else if (path.endsWith('/image-studio/generate')) generationCalls++
      else if (path.endsWith('/subscriptions/summary')) data = { subscriptions: [], total: 0 }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ code: 0, data }) })
    })
    const page = await context.newPage()
    await page.route('**/e2e-seed', route => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>seed</title>' }))
    await page.goto(`${base}/e2e-seed`)
    await page.evaluate(async user => new Promise((resolve, reject) => {
      const request = indexedDB.open(`sub2api-image-studio-${user.id}`, 1)
      request.onupgradeneeded = () => {
        for (const name of ['history', 'assets', 'categories', 'drafts', 'prompts', 'tasks']) request.result.createObjectStore(name, { keyPath: 'id' })
        request.transaction.objectStore('categories').put({ id: 'legacy-category', name: 'Legacy category' })
        request.transaction.objectStore('history').put({ id: 'legacy-history', marker: 'history bytes survive upgrade' })
        request.transaction.objectStore('drafts').put({ id: 'current', updatedAt: 1, references: [], snapshot: { groupID: 7, model: 'gpt-image-2', prompt: 'Keep this ordinary draft', size: '1024x1024', quality: 'auto', count: 1 } })
      }
      request.onsuccess = () => { request.result.close(); resolve() }
      request.onerror = () => reject(request.error)
    }), user)
    await page.evaluate(original => { localStorage.setItem('auth_token', `fixture.${btoa(JSON.stringify({ user_id: original.id }))}.fixture`); localStorage.setItem('auth_user', JSON.stringify(original)) }, user)
    await page.goto(`${base}/image-studio?tab=ecommerce`)
    const projects = page.locator('[data-ecommerce-project-editor]')
    await page.getByRole('main').getByRole('tab', { name: '电商创作', exact: true }).waitFor()
    await page.getByRole('button', { name: '新建项目', exact: true }).click()
    await projects.waitFor()
    await projects.getByLabel('品牌', { exact: true }).fill('Northstar')
    await projects.getByLabel('SKU', { exact: true }).fill('NS-01')
    await projects.getByText('商品身份锁', { exact: true }).click()
    await projects.getByLabel('形状', { exact: true }).fill('圆柱')
    await projects.getByRole('button', { name: '锁定商品身份', exact: true }).click()
    assert.equal(await projects.getByLabel('形状', { exact: true }).isDisabled(), true)
    await page.waitForTimeout(450)
    await page.reload()
    await page.getByRole('main').getByRole('tab', { name: '电商创作', exact: true }).waitFor()
    const picker = page.locator('[data-project-picker]')
    await projects.waitFor()
    await picker.click()
    const search = page.getByRole('searchbox', { name: '搜索项目' })
    assert.ok((await search.boundingBox()).width <= 360)
    await search.fill('NS-01')
    await page.getByText('Northstar · NS-01', { exact: true }).click()
    assert.equal(await picker.getAttribute('aria-expanded'), 'false')
    await projects.getByText('商品身份锁', { exact: true }).click()
    assert.equal(await projects.getByLabel('形状', { exact: true }).isDisabled(), true)
    assert.equal(await projects.getByLabel('SKU', { exact: true }).inputValue(), 'NS-01')
    await picker.click()
    await page.locator('li').filter({ hasText: 'Northstar · NS-01' }).getByRole('button', { name: '复制', exact: true }).click()
    await projects.getByLabel('SKU', { exact: true }).fill('NS-02')
    await page.waitForTimeout(450)
    const migration = await page.evaluate(async user => {
      const db = await new Promise((resolve, reject) => { const request = indexedDB.open(`sub2api-image-studio-${user.id}`); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error) })
      const result = await new Promise((resolve, reject) => {
        const tx = db.transaction(['categories', 'drafts', 'ecommerceProjects', 'history'], 'readonly')
        const requests = [tx.objectStore('categories').get('legacy-category'), tx.objectStore('drafts').get('current'), tx.objectStore('ecommerceProjects').getAll(), tx.objectStore('history').get('legacy-history')]
        tx.oncomplete = () => resolve({ version: db.version, legacyCategory: requests[0].result, draft: requests[1].result, projects: requests[2].result, history: requests[3].result })
        tx.onerror = () => reject(tx.error)
      })
      db.close()
      return result
    }, user)
    assert.equal(migration.version, 2)
    assert.equal(migration.legacyCategory.name, 'Legacy category')
    assert.equal(migration.draft.snapshot.prompt, 'Keep this ordinary draft')
    assert.equal(migration.history.marker, 'history bytes survive upgrade')
    assert.equal(migration.projects.length, 2)
    assert.deepEqual(migration.projects.map(item => item.sku).sort(), ['NS-01', 'NS-02'])
    const otherUser = { ...user, id: user.id + 1, email: 'other-projects@example.invalid' }
    await page.goto(`${base}/e2e-seed`)
    await page.evaluate(other => {
      localStorage.setItem('auth_token', `fixture.${btoa(JSON.stringify({ user_id: other.id }))}.fixture`)
      localStorage.setItem('auth_user', JSON.stringify(other))
    }, otherUser)
    await page.goto(`${base}/image-studio?tab=ecommerce`)
    await page.getByRole('main').getByRole('tab', { name: '电商创作', exact: true }).waitFor()
    await page.getByRole('button', { name: '新建项目', exact: true }).waitFor()
    await picker.click()
    assert.equal(await page.getByText('Northstar · NS-01', { exact: true }).count(), 0)
    await page.goto(`${base}/e2e-seed`)
    await page.evaluate(original => {
      localStorage.setItem('auth_token', `fixture.${btoa(JSON.stringify({ user_id: original.id }))}.fixture`)
      localStorage.setItem('auth_user', JSON.stringify(original))
    }, user)
    await page.goto(`${base}/image-studio?tab=ecommerce`)
    await page.getByRole('main').getByRole('tab', { name: '电商创作', exact: true }).waitFor()
    await projects.waitFor()
    await picker.click()
    await page.getByText('Northstar · NS-01', { exact: true }).waitFor()
    for (const width of [1440, 880, 375, 320]) {
      await page.setViewportSize({ width, height: 810 })
      await page.waitForFunction(() => document.documentElement.scrollWidth <= innerWidth, null, { timeout: 2000 })
      assert.ok((await search.boundingBox()).width <= 360)
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `overflow at ${width}`)
    }
    await page.keyboard.press('Escape')
    assert.equal(await picker.getAttribute('aria-expanded'), 'false')
    assert.equal(generationCalls, 0)
    console.log(JSON.stringify({ legacyIndexedDBUpgraded: true, legacyHistoryPreserved: true, originalDraftPreserved: true, identityLockRestored: true, independentProjectCopy: true, accountIsolation: true, generationCalls }))
    await context.close()
  } finally { await browser.close() }
})().catch(error => { console.error(error); process.exitCode = 1 })
