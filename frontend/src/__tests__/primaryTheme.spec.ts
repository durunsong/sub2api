// @vitest-environment node
import { readFileSync } from 'node:fs'
import postcss from 'postcss'
import tailwindcss from 'tailwindcss'
import { expect, it } from 'vitest'
import config from '../../tailwind.config.js'
import { platformAccentColor } from '../utils/platformColors'

function whiteContrast(hex: string) {
  const [r, g, b] = hex.slice(1).match(/../g)!.map(pair => {
    const v = parseInt(pair, 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05)
}

it('uses clear teal for the shared theme and fallback, not for individual platform colors', () => {
  const { primary } = config.theme.extend.colors
  expect(primary).toMatchObject({ 50: '#e9fcf9', 400: '#37dcce', 500: '#12b4ad', 600: '#088f8d', 700: '#096c6e' })
  expect(platformAccentColor('unknown')).toBe(primary[500])
  expect(platformAccentColor('deepseek')).toBe('#14b8a6')
})

it('keeps white text legible at both ends of the compiled primary button gradient', async () => {
  const source = readFileSync('src/style.css', 'utf8')
  const result = await postcss([tailwindcss({ ...config, content: [{ raw: 'btn-primary' }] })])
    .process(source, { from: 'src/style.css' })
  const stops: string[] = []
  result.root.walkRules(/^\.btn-primary(:hover)?$/, rule => {
    rule.walkDecls(/^--tw-gradient-(from|to)$/, decl => {
      if (decl.value.startsWith('#')) stops.push(decl.value.slice(0, 7))
    })
  })
  expect(stops.length).toBeGreaterThanOrEqual(2)
  for (const stop of stops) expect(whiteContrast(stop)).toBeGreaterThanOrEqual(4.5)
})

it('keeps both primary button gradient stops opaque on hover', async () => {
  const result = await postcss([tailwindcss({ ...config, content: [{ raw: 'btn-primary' }] })])
    .process(readFileSync('src/style.css', 'utf8'), { from: 'src/style.css' })
  const hoverStops = new Map<string, string>()
  result.root.walkRules(/^\.btn-primary:hover$/, rule => {
    rule.walkDecls(/^--tw-gradient-(from|to)$/, decl => hoverStops.set(decl.prop, decl.value))
  })

  const from = hoverStops.get('--tw-gradient-from')
  const to = hoverStops.get('--tw-gradient-to')
  expect(from).toContain('#096c6e')
  expect(to).toContain('#064f50')
  expect(to).not.toContain('/ 0)')
  for (const value of [from, to]) {
    const hex = value?.match(/#[0-9a-f]{6}/i)?.[0]
    expect(hex).toBeDefined()
    expect(whiteContrast(hex!)).toBeGreaterThanOrEqual(4.5)
  }
})
