import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, '.', 'VITE_');
  return {
    base: env.VITE_BASE_PATH || (command === 'build' ? '/climbingMaps/' : '/'),
    plugins: [react(), tailwindcss()],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/maplibre-gl')) return 'maplibre';
            if (id.includes('node_modules/lucide-react')) return 'icons';
            if (id.includes('node_modules/three')) return 'three';
            if (id.includes('src/data/woodson.json')) return 'woodson-data';
          },
        },
      },
    },
  };
});
