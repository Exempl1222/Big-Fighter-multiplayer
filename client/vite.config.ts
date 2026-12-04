import { defineConfig } from 'vite';

export default defineConfig({
  // relative asset paths, so the build also works under a sub-path such as GitHub Pages' /<repo>/
  base: './',
  server: { port: 5173 },
});
