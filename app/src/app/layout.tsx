import type { Metadata } from 'next'
import { Toaster } from 'sonner'
import { ThemeSync } from '@/components/theme-sync'
import './globals.css'

export const metadata: Metadata = {
  title: { default: 'schedulefa.st', template: '%s · schedulefa.st' },
  description: 'Share your link and let people book time with you. No back-and-forth.',
  // The .ico is for browsers and services that don't read SVG icons, or that only look for it by name (D-109).
  icons: { icon: [{ url: '/favicon.ico', sizes: '48x48' }, { url: '/favicon.svg', type: 'image/svg+xml' }], apple: '/apple-touch-icon.png' },
}

// Runs before the first paint. ThemeSync covers the pages it can't reach. Embedded pages stay light (D-096): they're
// part of someone else's website, which doesn't go dark when ours does.
const themeScript = `if(!location.pathname.startsWith('/embed/'))try{var t=localStorage.getItem('sf-theme');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}`

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <ThemeSync />
        {children}
        <Toaster position="bottom-right" richColors closeButton />
      </body>
    </html>
  )
}
