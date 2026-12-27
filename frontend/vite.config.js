import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Web version only: the picture and text that LinkedIn, WhatsApp and others show for a shared link
const linkPreview = (address) => {
  const site = address.replace(/\/*$/, '/')
  return {
    name: 'link-preview',
    transformIndexHtml: () => Object.entries({
      'og:type': 'website',
      'og:title': 'Macro Cycle Monitor',
      'og:description': 'Where each economy stands in its business and debt cycle. Official data from FRED, the World Bank, IMF, OECD, BIS and ECB, updated every day.',
      'og:url': site,
      'og:image': `${site}preview.png`,
      'og:image:width': '1200',
      'og:image:height': '630',
    }).map(([property, content]) => ({ tag: 'meta', attrs: { property, content }, injectTo: 'head' })),
  }
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'web' && process.env.SITE_URL ? [linkPreview(process.env.SITE_URL)] : [])],
  server: {
    proxy: {
      '/api': 'http://localhost:8000'
    }
  }
}))
