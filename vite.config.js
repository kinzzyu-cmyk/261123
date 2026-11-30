import { resolve } from 'node:path'
import { defineConfig, loadEnv } from 'vite'
import { firebaseSettings } from './src/firebaseSettings.js'

export default defineConfig(({ mode }) => ({
  define: {
    __FIREBASE_ACCESS_ENABLED__: JSON.stringify(firebaseSettings(loadEnv(mode, import.meta.dirname, 'VITE_')).enabled),
    __LOCAL_PRACTICE__: JSON.stringify(mode === 'local-test'),
  },
  build: {
    rollupOptions: {
      input: {
        home: resolve(import.meta.dirname, 'index.html'),
        student: resolve(import.meta.dirname, 'student.html'),
        teacher: resolve(import.meta.dirname, 'teacherMonitor.html'),
      },
    },
  },
}))
