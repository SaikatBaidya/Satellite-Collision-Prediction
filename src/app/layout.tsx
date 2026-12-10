import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { ClerkProvider } from '@clerk/nextjs'
import site from '../../.figma/make/site.json'
import '../index.css'

const siteConfig = site as {
  description?: string
  robots?: { index?: boolean }
}

export const metadata: Metadata = {
  title: { default: 'ConjunctionLab', template: '%s | ConjunctionLab' },
  description: siteConfig.description ?? 'Educational satellite conjunction analysis workspace.',
  robots: { index: siteConfig.robots?.index ?? false },
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body><ClerkProvider>{children}</ClerkProvider></body></html>
}
