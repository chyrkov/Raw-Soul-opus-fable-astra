import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Multi-page site: a hub at / and one page per project version.
export default defineConfig({
  appType: 'mpa',
  build: {
    rollupOptions: {
      input: {
        hub: resolve(import.meta.dirname, 'index.html'),
        opus: resolve(import.meta.dirname, 'rawsoul-opus-5.5/index.html'),
        fable: resolve(import.meta.dirname, 'rawsoul-fable-5.2/index.html'),
        astra: resolve(import.meta.dirname, 'astra-6.3/index.html'),
      },
    },
  },
  plugins: [
    {
      // Add the trailing slash to version URLs so relative ./src/* assets resolve.
      name: 'version-routes',
      configureServer: addRoutes,
      configurePreviewServer: addRoutes,
    },
  ],
});

function addRoutes(server) {
  server.middlewares.use((req, res, next) => {
    const m = req.url?.match(/^\/(rawsoul-(?:opus-5\.5|fable-5\.2)|astra-6\.3)(\?.*)?$/);
    if (m) {
      res.statusCode = 301;
      res.setHeader('Location', `/${m[1]}/${m[2] ?? ''}`);
      res.end();
      return;
    }
    next();
  });
}
