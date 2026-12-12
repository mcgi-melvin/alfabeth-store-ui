import { ref, watchEffect } from 'vue'

const STORAGE_KEY = 'color-mode'

const prefersDark =
  typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches

const isDark = ref<boolean>(
  localStorage.getItem(STORAGE_KEY) ? localStorage.getItem(STORAGE_KEY) === 'dark' : prefersDark
)

watchEffect(() => {
  document.documentElement.classList.toggle('app-dark', isDark.value)
  localStorage.setItem(STORAGE_KEY, isDark.value ? 'dark' : 'light')
})

export function useColorMode() {
  const toggle = () => (isDark.value = !isDark.value)
  return { isDark, toggle }
}
