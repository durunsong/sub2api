import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { annualAPI, type AnnualAction, type AnnualStatus } from '@/api/annualReport'
import { useAuthStore } from './auth'

export const useAnnualReportStore = defineStore('annualReport', () => {
  const auth = useAuthStore()
  const status = ref<AnnualStatus>()
  let generation = 0
  let pending = false
  watch(() => auth.user?.id, () => {
    generation++
    status.value = undefined
    pending = false
  }, { flush: 'sync' })

  async function refresh() {
    if (!auth.user?.id || pending) return
    const version = ++generation
    try {
      const result = await annualAPI.status()
      if (generation === version) status.value = result
    } catch {
      // An optional entry must not interrupt the rest of the dashboard.
      if (generation === version) status.value = undefined
    }
  }

  async function act(action: AnnualAction) {
    if (!auth.user?.id) return
    const version = ++generation
    pending = true
    try {
      const { report, ...next } = await annualAPI.act(action)
      if (version !== generation) return
      status.value = next
      return report
    } finally {
      if (version === generation) pending = false
    }
  }
  return { status, refresh, act }
})
