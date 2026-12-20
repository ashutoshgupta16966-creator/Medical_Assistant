import fs from 'fs';
import path from 'path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';

const basePath = process.env.BASE_PATH || '/';
const normalizedBase = basePath.endsWith('/') ? basePath : `${basePath}/`;
const apiTarget = process.env.API_SERVER_URL || 'http://localhost:5000';

function rewriteManifestForBase(raw: string): string {
  if (normalizedBase === '/') return raw;
  const manifest = JSON.parse(raw) as {
    start_url?: string;
    scope?: string;
    icons?: Array<{ src: string }>;
  };
  manifest.start_url = normalizedBase;
  manifest.scope = normalizedBase;
  if (Array.isArray(manifest.icons)) {
    manifest.icons = manifest.icons.map((icon) => ({
      ...icon,
      src: `${normalizedBase}${icon.src.replace(/^\/+/, '')}`,
    }));
  }
  return JSON.stringify(manifest, null, 2);
}

function pwaManifestBasePlugin(): Plugin {
  return {
    name: 'pwa-manifest-base',
    configureServer(server) {
      if (normalizedBase === '/') return;
      server.middlewares.use(`${normalizedBase}manifest.json`, (_req, res, next) => {
        try {
          const raw = fs.readFileSync(path.resolve(import.meta.dirname, 'public/manifest.json'), 'utf8');
          res.setHeader('Content-Type', 'application/manifest+json');
          res.end(rewriteManifestForBase(raw));
        } catch {
          next();
        }
      });
    },
    writeBundle(options) {
      if (normalizedBase === '/' || !options.dir) return;
      const manifestPath = path.join(options.dir, 'manifest.json');
      if (fs.existsSync(manifestPath)) {
        const raw = fs.readFileSync(manifestPath, 'utf8');
        fs.writeFileSync(manifestPath, rewriteManifestForBase(raw));
      }
    },
  };
}

// Provide fallback value if PORT is missing during static build time (e.g. on Vercel / CI)
const PORT = Number(process.env.PORT) || 3000;

export default defineConfig({
  base: basePath,
  plugins: [
    react(),
    tailwindcss(),
    pwaManifestBasePlugin(),
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
    },
    dedupe: ['react', 'react-dom'],
  },
  root: path.resolve(import.meta.dirname),
  build: {
    outDir: path.resolve(import.meta.dirname, 'dist/public'),
    emptyOutDir: true,
  },
  server: {
    port: PORT,
    strictPort: false,
    host: '0.0.0.0',
    allowedHosts: true,
    fs: {
      strict: true,
    },
    proxy: {
      '/api': {
        target: apiTarget,
        changeOrigin: true,
      },
    },
  },
  preview: {
    port: PORT,
    host: '0.0.0.0',
    allowedHosts: true,
  },
});
