import { describe, it, expect, vi } from 'vitest'
import { registrationChallenge, defaultPolicy } from '../signupProtection'

const { post } = vi.hoisted(() => ({ post: vi.fn() }))
vi.mock('@/api/client', () => ({ apiClient: { post } }))

describe('signup protection', () => {
  it('keeps old provider behaviour, isolates registration and respects a smart challenge', async () => {
    expect(defaultPolicy().mode).toBe('observe')
    expect(await registrationChallenge(undefined)).toBe(true)
    expect(post).not.toHaveBeenCalled()
    post.mockResolvedValue({ data: { required: false } })
    expect(await registrationChallenge('off')).toBe(false)
    expect(await registrationChallenge('all')).toBe(true)
    expect(await registrationChallenge('smart')).toBe(false)
    post.mockResolvedValueOnce({ data: { required: true } })
    expect(await registrationChallenge('smart')).toBe(true)
    await registrationChallenge('smart', 'issue')
    expect(post).toHaveBeenLastCalledWith('/auth/registration-check', expect.anything(), expect.objectContaining({ params: { scene: 'issue' } }))
    post.mockRejectedValueOnce(new Error('unavailable'))
    expect(await registrationChallenge('smart')).toBe(true)
  })
})
