import axios, { isAxiosError } from 'axios'

export const TOKEN_KEY = 'token'
export const SHOP_KEY = 'shop_id'

const http = axios.create({
  baseURL: import.meta.env.VITE_API_URL,
  headers: { 'Content-Type': 'application/json' }
})

http.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY)
  if (token) config.headers.Authorization = `Bearer ${token}`
  const shopId = localStorage.getItem(SHOP_KEY)
  if (shopId) config.headers['X-Shop-ID'] = shopId
  return config
})

/** Pulls the server's `message` out of a failed request, falling back to the generic error text. */
export function getErrorMessage(error: unknown, fallback = 'Something went wrong'): string {
  if (isAxiosError(error)) {
    const message = (error.response?.data as { message?: string } | undefined)?.message
    return message ?? error.message ?? fallback
  }
  if (error instanceof Error) return error.message
  return fallback
}

const ApiService = {
  /** headers: extra request headers (the storefront sends the customer's sign-in this way) */
  get: <T = unknown>(endpoint: string, params?: Record<string, unknown>, headers?: Record<string, string>) =>
    http.get<T>(endpoint, { params, headers }),
  post: <T = unknown>(endpoint: string, body: unknown = {}, headers?: Record<string, string>) => http.post<T>(endpoint, body, { headers }),
  put: <T = unknown>(endpoint: string, body: unknown = {}, headers?: Record<string, string>) => http.put<T>(endpoint, body, { headers }),
  delete: <T = unknown>(endpoint: string) => http.delete<T>(endpoint),
  /** Fetches a protected image or file as an object URL (revoke it when done) */
  objectUrl: async (endpoint: string) => URL.createObjectURL((await http.get<Blob>(endpoint, { responseType: 'blob' })).data),
  /** Downloads a file response (e.g. an Excel export) and saves it with the server's filename. */
  download: async (endpoint: string, params?: Record<string, unknown>, fallbackName = 'export.xlsx') => {
    try {
      const res = await http.get<Blob>(endpoint, { params, responseType: 'blob' })
      const match = /filename="?([^";]+)"?/.exec(String(res.headers['content-disposition'] ?? ''))
      const url = URL.createObjectURL(res.data)
      const a = Object.assign(document.createElement('a'), { href: url, download: match?.[1] ?? fallbackName })
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error) {
      // Error bodies arrive as a Blob too; turn them back into JSON so getErrorMessage works
      if (isAxiosError(error) && error.response?.data instanceof Blob) {
        try {
          error.response.data = JSON.parse(await error.response.data.text())
        } catch {
          /* keep the original error */
        }
      }
      throw error
    }
  }
}

export default ApiService
