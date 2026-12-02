const API = import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:8000' : '')
export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API}${path}`, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) } })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const detail = data?.detail
    const message = typeof detail === 'string' ? detail : detail?.message || detail?.detail || response.statusText
    throw new Error(message || 'Request failed')
  }
  return data as T
}
export const downloadExport = (format: 'json' | 'csv') => window.open(`${API}/api/export?format=${format}`, '_blank', 'noopener,noreferrer')
