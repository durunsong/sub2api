import { apiClient } from './client'

export interface GuideSummary {
  id: string
  slug?: string
  title: string
  category: string
  sort_order: number
}

export interface GuideSearchResult extends Omit<GuideSummary, 'sort_order'> {
  snippet: string
}

export interface GuideArticle extends GuideSummary {
  content: string
}

export type GuideInput = Omit<GuideArticle, 'id' | 'slug'>

export interface GuideDraft extends GuideArticle {
  revision: number
  published: boolean
  has_changes: boolean
}

const adminPath = (id: string) => `/admin/guides/${encodeURIComponent(id)}`

export const guideAPI = {
  async search(q: string, signal?: AbortSignal) {
    return (await apiClient.get<GuideSearchResult[]>('/guides/search', { params: { q }, signal })).data
  },
  async list() { return (await apiClient.get<GuideSummary[]>('/guides')).data },
  async get(id: string) { return (await apiClient.get<GuideArticle>(`/guides/${encodeURIComponent(id)}`)).data },
}

export const guideAdminAPI = {
  async list() { return (await apiClient.get<GuideDraft[]>('/admin/guides')).data },
  async create(input: GuideInput) { return (await apiClient.post<GuideDraft>('/admin/guides', input)).data },
  async update(id: string, input: GuideInput & { revision: number }) { return (await apiClient.put<GuideDraft>(adminPath(id), input)).data },
  async publish(id: string, revision: number) { return (await apiClient.post<GuideDraft>(`${adminPath(id)}/publish`, { revision })).data },
  async unpublish(id: string, revision: number) { return (await apiClient.post<GuideDraft>(`${adminPath(id)}/unpublish`, { revision })).data },
  async remove(id: string, revision: number) { await apiClient.delete(adminPath(id), { params: { revision } }) },
}
