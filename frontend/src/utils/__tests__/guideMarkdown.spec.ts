import { describe, expect, it, vi } from 'vitest'
import DOMPurify from 'dompurify'
import { renderGuideMarkdown } from '../guideMarkdown'

describe('guide article markup shared by the editor and reader', () => {
  it('supports explicit stable section IDs without allowing authored HTML attributes', () => {
    const { headings, html } = renderGuideMarkdown('## Claude Code\n## **安装** {#claude-code}\n## 设置 {#claude-code}\n## Renamed {#install}\n## Unsafe {#bad/id}\n\n<h2 id="injected" onclick="bad()">Safe</h2>')
    expect(headings.map(h => h.id)).toEqual(['claude-code-2', 'claude-code', 'claude-code-3', 'install', 'unsafe-badid', 'safe'])
    expect(headings[1].text).toBe('安装')
    expect(html).not.toContain('{#claude-code}')
    expect(html).toContain('<strong>安装</strong>')
    expect(html).not.toMatch(/onclick=|id="injected"/)
  })

  it('renders empty content when the sanitizer cannot create a fragment', () => {
    const sanitize = vi.spyOn(DOMPurify, 'sanitize').mockReturnValueOnce(null as never)
    try {
      expect(renderGuideMarkdown('<script>unsafe()</script>')).toEqual({ html: '', headings: [], hasImageSteps: false })
    } finally {
      sanitize.mockRestore()
    }
  })
  it('formats screenshot steps without treating ordinary tables as instructional layouts', () => {
    const { html } = renderGuideMarkdown('| 步骤 | 说明 |\n| --- | --- |\n| ![首页](https://example.com/one.png)<br>![菜单](https://example.com/two.png) | **入口**<br>点击菜单 |', '入口')
    const root = document.createElement('div')
    root.innerHTML = html
    expect(root.querySelector('table')?.classList.contains('guide-steps')).toBe(true)
    expect(root.querySelectorAll('.guide-steps td:first-child img')).toHaveLength(2)
    expect(root.querySelectorAll('th[scope="col"]')).toHaveLength(2)
    expect(root.querySelector('mark')?.textContent).toBe('入口')
    const plain = renderGuideMarkdown('| Product | Description |\n| --- | --- |\n| ![icon](https://example.com/icon.png) | Value |').html
    expect(plain).not.toContain('guide-steps')
    expect(renderGuideMarkdown('<table class="guide-steps" style="position:fixed"><tr><td>x</td></tr></table>').html).not.toMatch(/class=|style=/)
  })
  it('builds stable collision-free anchors from rendered heading text', () => {
    const { headings, html } = renderGuideMarkdown('## 1. **开通** VA\n## 1. 开通 VA\n### 1. 开通 VA-2\n\n[首节](#1-开通-va)')
    expect(headings.map(h => h.id)).toEqual(['1-开通-va', '1-开通-va-2', '1-开通-va-2-2'])
    expect(headings[0]).toMatchObject({ text: '1. 开通 VA', level: 2 })
    expect(html).toContain('id="1-开通-va"')
    expect(html).toContain('<strong>开通</strong>')
  })
  it('marks literal search terms in visible text without changing links or stable heading IDs', () => {
    const { html, headings } = renderGuideMarkdown('## A+B\n\n[a+b](https://example.com/a+b)', 'a+b')
    expect(html.match(/<mark>/g)).toHaveLength(2)
    expect(html).toContain('href="https://example.com/a+b"')
    expect(headings[0].id).toBe('ab')
  })
  it('retains tables, code and normal images while stripping active markup and unsafe URLs', () => {
    const { html } = renderGuideMarkdown('| A | B |\n| - | - |\n| a | b |\n\n```sh\ntest\n```\n\n![demo](https://example.com/docs.png)\n\n<iframe src="/admin"></iframe>\n\n[bad](javascript:noop)')
    expect(html).toContain('<table>')
    expect(html).toContain('<pre><code')
    expect(html).toContain('https://example.com/docs.png')
    expect(html).not.toMatch(/<iframe|href="javascript:/i)
  })
})

it('normalizes display text without rewriting snippets, links or heading anchors', () => {
  const { html, headings } = renderGuideMarkdown('## Gork\n\n[智普](https://example.org/Gork) `Gork`')
  expect(headings[0]).toEqual({ id: 'gork', text: 'Grok', level: 2 })
  expect(html).toContain('href="https://example.org/Gork">智谱</a>')
  expect(html).toContain('<code>Gork</code>')
})
