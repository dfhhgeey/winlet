import { defineConfig } from 'vite';

// Конфигурация Vite для работы в составе Tauri 2
export default defineConfig({
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: {
      // Исключаем директорию Rust-сборки из отслеживания файлов
      ignored: ['**/src-tauri/**'],
    },
  },
  build: {
    target: 'es2022',
  },
});
