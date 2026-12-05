import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 静的ホスティング / GitHub Pages 対応のため既定ベースパスを './' とし、環境変数 VITE_BASE_PATH で上書き可能にする
export default defineConfig({
  base: process.env.VITE_BASE_PATH || './',
  plugins: [react()],
});
