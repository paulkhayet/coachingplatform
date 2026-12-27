'use client'

export function toggleTheme() {
  const dark = document.documentElement.classList.toggle('dark')
  try {
    localStorage.setItem('sf-theme', dark ? 'dark' : 'light')
  } catch {
    /* storage unavailable */
  }
}
