import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    open: true,
    proxy: {
      // Open Food Facts 검색 서버는 CORS 헤더를 주지 않아서 개발 서버가 대신 호출해 준다.
      '/off-search': {
        target: 'https://search.openfoodfacts.org',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/off-search/, '/search'),
      },
    },
  },
})
