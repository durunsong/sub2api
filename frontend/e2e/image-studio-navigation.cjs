/* eslint-disable @typescript-eslint/no-var-requires -- Uses the host-provided Playwright bundle via NODE_PATH. */
// Real menu navigation, requests, IndexedDB and Web Locks; HTTP responses are fixtures.
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:5187'
const user = { id: 900008, email: 'navigation@example.invalid', username: 'Navigation', role: 'user', status: 'active', balance: 100, concurrency: 5, allowed_groups: [7] }
const model = { id: '7:gpt-image-2', group_id: 7, group_name: 'Images', model: 'gpt-image-2', label: 'GPT Image 2', protocol: 'images', sizes: ['1024x1024'], qualities: ['auto'], max_images: 1, max_references: 3, pricing: { currency: 'USD', mode: 'image', image_price_1k: 0.03 } }

async function readLocal(page, store) {
  return page.evaluate(async ({ userID, store }) => {
    const db = (await import('/src/features/image-studio/storage.ts')).createImageStudioDB(userID)
    try { return store === 'history' ? await db.listHistory() : await db.listTasks() }
    finally { db.close() }
  }, { userID: user.id, store })
}

async function waitFor(check) {
  const deadline = Date.now() + 15000
  while (!await check()) {
    assert.ok(Date.now() < deadline, 'Expected browser state was not reached within 15 seconds')
    await new Promise(resolve => setTimeout(resolve, 50))
  }
}

(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' })
  try {
    const context = await browser.newContext()
    await context.addInitScript(user => {
      localStorage.setItem('auth_token', `fixture.${btoa(JSON.stringify({ user_id: user.id }))}.fixture`)
      localStorage.setItem('auth_user', JSON.stringify(user))
      localStorage.setItem('sub2api_locale', 'zh')
      localStorage.setItem(`user_guide_${user.id}_user_v4_interactive`, 'true')
    }, user)
    const pending = [], errors = []
    let generations = 0, image
    await context.route('**/setup/status', route => route.fulfill({
      contentType: 'application/json', body: JSON.stringify({ code: 0, data: { needs_setup: false } })
    }))
    await context.route('**/api/v1/**', async route => {
      const path = new URL(route.request().url()).pathname
      let data = []
      if (path.endsWith('/auth/me')) data = user
      else if (path.endsWith('/settings/public')) data = { site_name: 'Sub2API', custom_menu_items: [], backend_mode_enabled: false }
      else if (path.endsWith('/image-studio/catalog')) data = { enabled: true, models: [model] }
      else if (path.endsWith('/image-studio/generate')) {
        generations++
        await new Promise(resolve => pending.push(resolve))
        data = { images: [{ b64_json: image, mime_type: 'image/png' }] }
      }
      try { await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ code: 0, data }) }) }
      catch (error) { if (!/closed|canceled|disposed|Target/.test(String(error))) throw error }
    })
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    page.on('dialog', dialog => dialog.accept())
    await page.goto(`${base}/image-studio`)
    await page.locator('#studio-prompt').waitFor()
    image = await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 16
      canvas.getContext('2d').fillRect(0, 0, 16, 16)
      return canvas.toDataURL('image/png').split(',')[1]
    })
    await page.locator('#studio-prompt').fill('Navigation batch')
    await page.locator('#studio-count').fill('4')
    await page.getByRole('button', { name: '开始生成', exact: true }).last().click()
    await waitFor(() => generations === 3)
    const initialTasks = await readLocal(page, 'tasks')
    assert.equal(initialTasks.length, 4)
    await page.locator('a[href="/guides"]').first().click()
    await page.waitForURL('**/guides')
    assert.equal(await page.locator('#studio-prompt').count(), 0)

    const observer = await context.newPage()
    await observer.goto(`${base}/image-studio`)
    await observer.getByText('另一个标签页仍在处理 4 个任务。请在原页面查看进度；完成的图片会自动同步。', { exact: true }).waitFor()
    assert.ok((await readLocal(observer, 'tasks')).every(task => ['running', 'queued'].includes(task.status)))
    assert.equal(generations, 3)

    await page.goBack()
    await page.locator('#studio-prompt').waitFor()
    assert.equal(await page.locator('#studio-prompt').inputValue(), 'Navigation batch')
    assert.deepEqual((await readLocal(page, 'tasks')).map(task => task.id).sort(), initialTasks.map(task => task.id).sort())
    assert.equal(generations, 3)
    await page.goForward()
    await page.waitForURL('**/guides')
    pending.shift()()
    await waitFor(() => generations === 4)
    pending.splice(0).forEach(finish => finish())
    await waitFor(async () => (await readLocal(page, 'history')).length === 4)
    assert.equal((await readLocal(page, 'tasks')).length, 0)
    await page.locator('a[href="/image-studio"]').first().click()
    await page.locator('#studio-prompt').waitFor()
    await page.getByRole('button', { name: '展开这一组', exact: true }).first().click()
    await page.getByRole('button', { name: '局部重绘', exact: true }).first().waitFor()
    assert.equal(generations, 4, 'Returning must not replay a generation')
    await observer.close()

    await page.locator('#studio-count').fill('1')
    await page.locator('#studio-prompt').fill('Reload boundary')
    await page.getByRole('button', { name: '开始生成', exact: true }).last().click()
    await waitFor(() => generations === 5)
    await page.reload()
    await page.getByText('已中断', { exact: true }).waitFor()
    pending.splice(0).forEach(finish => finish())
    await page.getByRole('button', { name: '刷新', exact: true }).first().click()
    await page.getByText('已中断', { exact: true }).waitFor()
    assert.equal(generations, 5, 'Reload must not replay a billable request')
    assert.equal((await readLocal(page, 'history')).length, 4)

    await page.locator('#studio-prompt').fill('Account A queued work')
    await page.locator('#studio-count').fill('4')
    await page.getByRole('button', { name: '开始生成', exact: true }).last().click()
    await waitFor(() => generations === 8)
    await page.locator('a[href="/guides"]').first().click()
    await page.waitForURL('**/guides')
    const otherAccountTab = await context.newPage()
    await otherAccountTab.goto(`${base}/guides`)
    await otherAccountTab.evaluate(() => {
      localStorage.setItem('auth_token', `fixture.${btoa(JSON.stringify({ user_id: 900099 }))}.fixture`)
      localStorage.setItem('auth_user', JSON.stringify({ id: 900099 }))
    })
    await waitFor(async () => !(await page.evaluate(async () => (await navigator.locks.query()).held.some(lock => lock.name?.startsWith('sub2api-image-studio-owner:900008:')))))
    pending.splice(0).forEach(finish => finish())
    await page.locator('a[href="/image-studio"]').first().click()
    await page.locator('#studio-prompt').waitFor()
    assert.equal(await page.locator('#studio-prompt').inputValue(), '')
    assert.equal(await page.locator('#studio-count').inputValue(), '1')
    assert.equal(generations, 8, 'Account A queue must never dispatch its fourth request as account B')
    assert.equal((await readLocal(page, 'history')).length, 4)
    assert.deepEqual(errors, [])
    console.log(JSON.stringify({ menuNavigation: true, backForward: true, queueContinued: true, savedWhileAway: true, sameTaskIDs: true, liveOwnerProtected: true, reloadInterrupted: true, noReplay: true, crossTabAccountIsolated: true, pageErrors: errors.length }, null, 2))
  } finally { await browser.close() }
})().catch(error => { console.error(error); process.exitCode = 1 })
