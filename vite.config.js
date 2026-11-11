import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Multi-page site: a hub at / and one page per project version.
export default defineConfig({
  appType: 'mpa',
  build: {
    rollupOptions: {
      input: {
        hub: resolve(__dirname, 'index.html'),
        opus: resolve(__dirname, 'rawsoul-opus-5.5/index.html'),
        fable: resolve(__dirname, 'rawsoul-fable-5.2/index.html'),
      },
    },
  },
  plugins: [
    {
      // Serve /rawsoul-xxx (no trailing slash) as its index page in dev & preview.
      name: 'version-routes',
      configureServer: addRoutes,
      configurePreviewServer: addRoutes,
    },
  ],
});

function addRoutes(server) {
  server.middlewares.use((req, _res, next) => {
    const m = req.url.match(/^\/(rawsoul-(?:opus-5\.5|fable-5\.2))(\?.*)?$/);
    if (m) req.url = `/${m[1]}/${m[2] || ''}`;
    next();
  });
}
