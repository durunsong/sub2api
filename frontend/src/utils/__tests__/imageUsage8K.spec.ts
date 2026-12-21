import { expect, it } from 'vitest'
import { formatImageBillingSize, formatImageSizeBreakdown } from '../imageUsage'

it('recognizes 8K billing and includes 8K outputs in mixed usage', () => {
  const row = {
    image_size: '8K', image_size_source: 'output' as const,
    image_input_size: null, image_output_size: '8192x8192',
    image_size_breakdown: { '8K': 2, '1K': 1 }
  }
  expect(formatImageBillingSize(row, key => key)).toBe('8K')
  expect(formatImageSizeBreakdown(row)).toBe('1K x 1, 8K x 2')
})
