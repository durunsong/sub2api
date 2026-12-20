/* eslint-disable @typescript-eslint/no-var-requires */
// Local browser fixture: never calls a provider or production backend.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { chromium } = require('playwright')
const base = process.env.STUDIO_TEST_URL || 'http://127.0.0.1:5179'
const output = process.env.STUDIO_SCREENSHOT_DIR || '/tmp/sub2api-video-studio-ui'
const video = fs.readFileSync(process.env.STUDIO_VIDEO_FIXTURE || '/tmp/sub2api-video-fixture.mp4')
const user = {
  id: 900021,
  email: 'video@example.invalid',
  username: 'Video',
  role: 'admin',
  status: 'active',
  balance: 100,
  concurrency: 5,
  allowed_groups: [7]
}
const muse = process.env.STUDIO_PROTOCOL === 'muse'
const model = muse ? 'muse-video' : 'grok-imagine-video-1.5'
const videoModel = {
  id: `7:${model}`,
  group_id: 7,
  group_name: 'Video Group',
  model,
  label: muse ? 'Muse Video' : 'Grok Video 1.5',
  protocol: muse ? 'muse' : 'grok',
  capabilities: {
    standard: { max_resolution: 1080, max_seconds: 15 },
    reference: { max_resolution: muse ? 1080 : 720, max_seconds: 15 },
    max_references: 9,
    max_frames: muse ? 0 : 2
  }
}
const imageModel = {
  id: '7:gpt-image-2',
  group_id: 7,
  group_name: 'Images',
  model: 'gpt-image-2',
  label: 'GPT Image 2',
  protocol: 'images',
  sizes: ['1024x1024'],
  qualities: ['auto'],
  max_images: 1,
  max_references: 3,
  supports_mask: true,
  pricing: {
    currency: 'USD',
    mode: 'image',
    rate_multiplier: 1,
    image_price_1k: 0.03,
    image_price_2k: 0.06,
    image_price_4k: 0.12
  }
}
;(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' })
  try {
    const context = await browser.newContext({ viewport: { width: 1512, height: 1000 }, locale: 'zh-CN' })
    await context.addInitScript((user) => {
      localStorage.setItem('auth_token', 'test.' + btoa(JSON.stringify({ user_id: user.id })) + '.test')
      localStorage.setItem('auth_user', JSON.stringify(user))
      localStorage.setItem('sub2api_locale', 'zh')
      localStorage.setItem('admin_guide_900021_admin_v4_interactive', 'true')
    }, user)
    const png = await (async () => {
      const page = await context.newPage()
      const data = await page.evaluate(() => {
        const canvas = document.createElement('canvas')
        canvas.width = 160
        canvas.height = 90
        canvas.getContext('2d').fillRect(0, 0, 160, 90)
        return canvas.toDataURL('image/png').split(',')[1]
      })
      await page.close()
      return data
    })()
    const speech = fs.readFileSync(process.env.STUDIO_SPEECH_FIXTURE || '/tmp/sub2-prod-speech.mp3')
    let generates = 0,
      polls = 0,
      completed = true,
      savedConfig = { enabled: true, models: [] }
    const bodies = [],
      writes = [],
      errors = []
    await context.route('**/setup/status', (route) =>
      route.fulfill({ json: { code: 0, data: { needs_setup: false } } })
    )
    await context.route('**/api/v1/**', async (route) => {
      const req = route.request(),
        url = new URL(req.url())
      let data = []
      if (req.method() !== 'GET') writes.push(url.pathname)
      if (url.pathname.endsWith('/auth/me')) data = user
      else if (url.pathname.endsWith('/settings/public'))
        data = {
          site_name: 'Sub2API',
          site_logo: '',
          backend_mode_enabled: false,
          custom_menu_items: [],
          available_channels_enabled: true
        }
      else if (url.pathname.endsWith('/image-studio/videos/catalog'))
        data = { enabled: true, models: [videoModel] }
      else if (url.pathname.endsWith('/image-studio/videos/config')) {
        if (req.method() === 'PUT') savedConfig = req.postDataJSON()
        data = savedConfig
      } else if (url.pathname.endsWith('/image-studio/videos/generate')) {
        generates++
        bodies.push(req.postDataJSON())
        data = { id: `task-${generates}`, status: 'pending' }
      } else if (url.pathname.endsWith('/image-studio/videos/status')) {
        polls++
        data = {
          id: url.searchParams.get('task_id'),
          status: completed ? 'completed' : 'pending',
          progress: completed ? 100 : 25
        }
      } else if (url.pathname.endsWith('/image-studio/videos/content')) {
        await route.fulfill({ status: 200, contentType: 'video/mp4', body: video })
        return
      } else if (url.pathname.endsWith('/image-studio/catalog'))
        data = { enabled: true, models: [imageModel] }
      else if (url.pathname.endsWith('/image-studio/config')) data = { enabled: true, models: [] }
      else if (url.pathname.endsWith('/image-studio/workflow-models'))
        data = { enabled: true, models: [{ ...imageModel, id: '7:writer', label: 'Writer' }] }
      else if (url.pathname.endsWith('/videos/frame'))
        data = {
          images: [
            {
              mime_type: 'image/png',
              b64_json: png
            }
          ]
        }
      else if (url.pathname.endsWith('/videos/voices')) data = [{ id: 7, name: 'Voice' }]
      else if (url.pathname.endsWith('/videos/speech'))
        return route.fulfill({ contentType: 'audio/mpeg', body: speech })
      else if (url.pathname.endsWith('/videos/plan'))
        data = {
          assets: [{ name: 'Lee', kind: 'character', description: 'blue coat' }],
          episodes: ['First', 'Second'].map((title) => ({
            title,
            shots: ['coast', 'dawn', 'harbor'].map((prompt) => ({
              prompt,
              speech: 'Hello',
              assets: ['Lee'],
              seconds: 6
            }))
          }))
        }
      else if (url.pathname.endsWith('/usage'))
        data = {
          items: [
            {
              user_id: user.id,
              request_id: 'grok-video:task-1',
              group_id: 7,
              id: 10,
              actual_cost: 0.23,
              billing_type: 0
            }
          ]
        }
      else if (url.pathname.endsWith('/admin/groups/all'))
        data = [{ id: 7, name: 'Video Group', platform: muse ? 'openai' : 'grok', status: 'active' }]
      else if (url.pathname.includes('/subscriptions/summary')) data = { subscriptions: [], total: 0 }
      else if (url.pathname.includes('/version')) data = { version: 'test' }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ code: 0, data })
      })
    })
    const page = await context.newPage()
    page.on('pageerror', (e) => {
      errors.push(e.message)
      console.error('PAGEERROR', e.message)
    })
    page.setDefaultTimeout(9000)
    page.on('dialog', (dialog) => dialog.accept())
    page.on('console', (msg) => {
      if (msg.type() === 'error') console.error(msg.text().slice(0, 200))
    })
    const ui = page.locator('[data-production]')
    const button = (name) => ui.getByRole('button', { name, exact: true })
    const click = (name) => button(name).click()
    const ready = async () => {
      await page.getByRole('button', { name: '专业创作', exact: true }).click()
      await ui.locator('textarea.source').waitFor()
    }
    try {
      await page.goto(`${base}/image-studio?tab=video`)
      await ready()
      await ui.locator('textarea.source').fill('Two episodes by the sea')
      const settings = ui.locator('aside details select')
      await settings.nth(0).selectOption('7:writer')
      await settings.nth(1).selectOption(imageModel.id)
      await settings.nth(2).selectOption(videoModel.id)
      await settings.nth(3).selectOption('7')
      if (muse) await ui.getByLabel('项目生成模式').selectOption('reference')
      await click('AI 导演规划')
      await button('确认制作计划').waitFor()
      await ui.getByText('已保存到本机').waitFor()
      await page.reload()
      await ready()
      assert.equal(writes.filter((w) => w.endsWith('/videos/plan')).length, 1)
      await click('确认制作计划')
      await ui.locator('.strip button').nth(2).waitFor()
      assert.deepEqual(await ui.locator('.episodes button span').allTextContents(), ['First', 'Second'])
      await click('生成缺失视频 · 3')
      await ui.getByRole('alert').filter({ hasText: '第 1 镜' }).waitFor()
      assert.equal(generates, 0)
      if (!muse) {
        await click('补齐分镜图 · 3')
        await ui.getByRole('alert').filter({ hasText: '所选资产缺少图片' }).waitFor()
        assert.equal(writes.filter((w) => w.endsWith('/videos/frame')).length, 0)
      }
      await click('资产')
      await click('生成设定图')
      await ui.locator('.asset img').waitFor()
      await click('分镜')
      if (!muse) {
        await click('生成分镜图')
        await ui.locator('.thumb').nth(1).waitFor()
        await click('生成缺失视频 · 3')
        await ui.getByRole('alert').filter({ hasText: '第 2 镜' }).waitFor()
        assert.equal(generates, 0)
        await click('补齐分镜图 · 2')
        await ui.locator('fieldset:enabled').waitFor()
        assert.equal(writes.filter((w) => w.endsWith('/videos/frame')).length, 4)
        await ui.locator('.strip button').first().click()
        await ui.getByLabel('画面与运镜').fill('coast edited')
        await click('生成缺失视频 · 3')
        await ui.getByRole('alert').filter({ hasText: '沿用原图' }).waitFor()
        assert.equal(generates, 0)
        await click('核对后沿用原图')
        await click('全项目生成缺失视频 · 6')
        await ui.getByRole('alert').filter({ hasText: 'Second' }).waitFor()
        assert.equal(generates, 0)
        await ui.locator('.episodes button').first().click()
        await click('剪辑与导出')
        fs.mkdirSync(output, { recursive: true })
        // Headless Chrome: exercise the browser print stylesheet without a system dialog.
        await page.exposeFunction('saveSheet', async () => {
          await page.pdf({ path: `${output}/boards.pdf`, format: 'A4' })
        })
        await page.evaluate(() => {
          window.print = () => window.saveSheet()
        })
        await click('打印分镜表 / 存为 PDF')
        await ui.locator('fieldset:enabled').waitFor()
        assert.ok(fs.statSync(`${output}/boards.pdf`).size > 1000)
        for (const [label, file] of [
          ['分镜图片包', 'frames.zip'],
          ['预演 MP4', 'boards.mp4']
        ]) {
          const [download] = await Promise.all([
            page.waitForEvent('download', { timeout: 30000 }),
            click(label)
          ])
          await download.saveAs(`${output}/${file}`)
        }
        assert.equal(generates, 0)
        await click('分镜')
      }
      await click('生成缺失视频 · 3')
      await page.waitForFunction(() => document.querySelectorAll('.strip video').length === 3)
      await ui.locator('fieldset:enabled').waitFor()
      assert.equal(generates, 3)
      await click('生成配音')
      await ui.locator('audio').waitFor()
      await click('剪辑与导出')
      await click('后移 →')
      await ui.getByLabel('入点（秒）').fill('0.2')
      await ui.getByLabel('出点（秒）').fill('1.2')
      await ui.getByText('已保存到本机').waitFor()
      fs.mkdirSync(output, { recursive: true })
      await page.screenshot({ path: `${output}/edit.png`, fullPage: true })
      for (const [name, file] of [
        ['导出 MP4', 'cut.mp4'],
        ['剪映草稿（实验）', 'edit.zip'],
        ['备份项目', 'copy.studio']
      ]) {
        const [download] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), click(name)])
        await download.saveAs(`${output}/${file}`)
        assert.ok(fs.statSync(`${output}/${file}`).size > 1000)
      }
      await click('任务与费用')
      await click('核对用量')
      await ui.getByText(/0\.23/).first().waitFor()
      await page.reload()
      await ready()
      await ui.locator('.episodes button').first().click()
      await click('分镜')
      await ui.locator('.strip video').nth(2).waitFor()
      assert.equal(generates, 3)
      await click('剪辑与导出')
      await ui.locator('.strip button').nth(1).click()
      assert.equal(await ui.getByLabel('入点（秒）').inputValue(), '0.2')
      // The known provider task is resumed via GETs, not an additional paid create.
      completed = false
      const before = polls
      await click('分镜')
      await Promise.all([
        page.waitForResponse((r) => r.url().includes('/videos/status') && r.url().includes('task-4')),
        click('重新生成')
      ])
      assert.ok(polls > before)
      assert.equal(generates, 4)
      await click('暂停后续任务')
      await ui.locator('fieldset:enabled').waitFor({ timeout: 2500 })
      await button('取回原任务').waitFor()
      await page.reload()
      await ready()
      completed = true
      await click('任务与费用')
      await click('取回原任务')
      await ui.locator('fieldset:enabled').waitFor()
      assert.equal(generates, 4)
      await ui.locator('.episodes button').first().click()
      await click('分镜')
      await ui.locator('.strip button').nth(1).click()
      assert.equal(await ui.getByLabel('选用版本').locator('option').count(), 2)
      // Both tabs read the same revision. Only the first writer can commit it.
      const other = await context.newPage()
      await other.goto(`${base}/image-studio?tab=video`)
      await other.getByRole('button', { name: '专业创作', exact: true }).click()
      other.setDefaultTimeout(5000)
      const peer = other.locator('[data-production]')
      await peer.locator('textarea.source').waitFor()
      await click('剧本')
      await ui.locator('textarea.source').fill('first tab')
      await ui.getByText('已保存到本机').waitFor()
      await peer.locator('textarea.source').fill('second tab')
      await peer.getByText(/另一个标签页/).waitFor()
      await other.close()
      await ui.locator('input[accept=".studio"]').setInputFiles(`${output}/copy.studio`)
      await page.waitForFunction(
        () => document.querySelectorAll('[data-production] aside>select option').length === 2
      )
      await page.setViewportSize({ width: 390, height: 844 })
      await page.evaluate(() => document.documentElement.classList.add('dark'))
      await page.waitForFunction(() => document.documentElement.scrollWidth <= innerWidth)
      await page.screenshot({ path: `${output}/mobile.png`, fullPage: true })
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      assert.equal(generates, 4)
      assert.ok(
        bodies.every(
          (b) => b.production && b.references.length === 1 && b.mode === (muse ? 'reference' : 'frames')
        )
      )
      assert.equal(writes.filter((w) => w.endsWith('/videos/plan')).length, 1)
      assert.deepEqual(errors, [])
      if (muse) {
        // In the restored copy episode 1 is complete, episode 2 has three shots.
        await page.setViewportSize({ width: 1512, height: 1000 })
        await click('分镜')
        completed = false
        await Promise.all([
          page.waitForResponse((r) => r.url().includes('/videos/status') && r.url().includes('task-5')),
          click('全项目生成缺失视频 · 3')
        ])
        await click('暂停后续任务')
        await ui.locator('fieldset:enabled').waitFor({ timeout: 2500 })
        assert.equal(generates, 5)
        await click('定位镜头')
        await ui.getByLabel('画面与运镜').fill('changed during retrieval')
        await ui.getByText('已保存到本机').waitFor()
        await page.reload()
        await ready()
        assert.equal(await ui.locator('.episodes button[aria-pressed=true] span').innerText(), 'Second')
        completed = true
        await click('任务与费用')
        await click('取回原任务')
        await ui.getByRole('alert').filter({ hasText: '仅加入历史' }).waitFor()
        await click('定位镜头')
        assert.equal(await ui.getByLabel('选用版本').inputValue(), '')
        await button('生成缺失视频 · 2').waitFor()
        assert.equal(generates, 5)
        await click('剧本')
      }
      // A storage event for a different account closes the editor and drops the prior view.
      await page.evaluate(() =>
        window.dispatchEvent(new StorageEvent('storage', { key: 'auth_user', newValue: '{"id":42}' }))
      )
      await ui.locator('textarea.source').waitFor({ state: 'detached' })
      assert.deepEqual(errors, [])
      console.log(
        'PASS: planning, batch, speech, edit, dual export, matched usage, reload, backup and mobile',
        writes
      )
    } catch (error) {
      console.error((await page.locator('body').innerText()).slice(0, 1800))
      console.error('requests', writes)
      throw error
    }
  } finally {
    await browser.close()
  }
})().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
