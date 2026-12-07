import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { APP_VERSION } from './src/domain/datesAndIdentity.ts';

const APP_REVISION_ID = `v${APP_VERSION}`;

let cachedRevisionStamp: {
  signature: string;
  stamp: { revisionId: string; buildHash: string; builtAtIso: string };
} | null = null;

function computeWorkspaceRevisionStamp(rootDir: string): {
  revisionId: string;
  buildHash: string;
  builtAtIso: string;
} {
  const trackedFiles: Array<{ absPath: string; relLabel: string; mtimeMs: number; size: number }> = [];
  let maxMtimeMs = 0;

  const collectFile = (absPath: string, relLabel: string) => {
    if (!fs.existsSync(absPath)) return;
    const stat = fs.statSync(absPath);
    if (!stat.isFile()) return;
    if (stat.mtimeMs > maxMtimeMs) {
      maxMtimeMs = stat.mtimeMs;
    }
    trackedFiles.push({ absPath, relLabel, mtimeMs: stat.mtimeMs, size: stat.size });
  };

  collectFile(path.resolve(rootDir, 'index.html'), 'index.html');
  const srcDir = path.resolve(rootDir, 'src');
  const walkSrcDir = (dirAbs: string, relPrefix: string) => {
    if (!fs.existsSync(dirAbs)) return;
    const entries = fs.readdirSync(dirAbs, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const fullPath = path.join(dirAbs, entry.name);
      const relLabel = `${relPrefix}/${entry.name}`;
      if (entry.isDirectory()) {
        walkSrcDir(fullPath, relLabel);
      } else if (
        entry.isFile() &&
        (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx') || entry.name.endsWith('.css')) &&
        !entry.name.endsWith('.test.ts')
      ) {
        collectFile(fullPath, relLabel);
      }
    }
  };
  walkSrcDir(srcDir, 'src');

  const signature = trackedFiles
    .map((f) => `${f.relLabel}:${Math.trunc(f.mtimeMs)}:${f.size}`)
    .join('|');
  if (cachedRevisionStamp && cachedRevisionStamp.signature === signature) {
    return cachedRevisionStamp.stamp;
  }

  const hash = crypto.createHash('sha256');
  for (const file of trackedFiles) {
    hash.update(file.relLabel);
    hash.update('\0');
    hash.update(fs.readFileSync(file.absPath));
    hash.update('\0');
  }

  const shortHex = hash.digest('hex').slice(0, 12);
  const builtAtIso = maxMtimeMs > 0 ? new Date(maxMtimeMs).toISOString() : new Date().toISOString();
  const stamp = {
    revisionId: APP_REVISION_ID,
    buildHash: shortHex,
    builtAtIso,
  };
  cachedRevisionStamp = { signature, stamp };
  return stamp;
}

function injectRevisionMetaTag(
  html: string,
  stamp: { revisionId: string; buildHash: string; builtAtIso: string }
): string {
  const metaTag = `<meta name="app-build-revision" content="${stamp.revisionId}" data-revision-hash="${stamp.buildHash}" data-built-at="${stamp.builtAtIso}" />`;
  const existingMetaRegex = /<meta[^>]*name=["']app-build-revision["'][^>]*>/i;
  if (existingMetaRegex.test(html)) {
    return html.replace(existingMetaRegex, metaTag);
  }
  return html.replace('<head>', `<head>\n  ${metaTag}`);
}

/**
 * Plugin Vite autonome PWA hors-ligne : estampille la révision déterministe dans `index.html` et `sw.js`,
 * neutralise toute référence CDN morte transitive dans les chunks JS, et produit `dist/` ainsi que
 * `dist_pret_a_heberger/` sans générer aucun fichier `.html` monolithique autonome.
 */
function pwaOfflineBuildPlugin(): Plugin {
  const rootDir = import.meta.dirname;
  return {
    name: 'mes-agendas-autonomes-pwa',
    enforce: 'post',
    transformIndexHtml(html, ctx) {
      if (ctx?.server) {
        return injectRevisionMetaTag(html, {
          revisionId: APP_REVISION_ID,
          buildHash: 'dev',
          builtAtIso: new Date().toISOString(),
        });
      }
      const stamp = computeWorkspaceRevisionStamp(rootDir);
      return injectRevisionMetaTag(html, stamp);
    },
    configureServer(server) {
      let htmlProxyPrewarmPromise: Promise<void> | null = null;
      const ensureHtmlProxyWarmed = (): Promise<void> => {
        if (!htmlProxyPrewarmPromise) {
          htmlProxyPrewarmPromise = (async () => {
            try {
              const indexAbsPath = path.resolve(rootDir, 'index.html');
              if (fs.existsSync(indexAbsPath)) {
                const rawIndexHtml = fs.readFileSync(indexAbsPath, 'utf-8');
                await server.transformIndexHtml('/index.html', rawIndexHtml, '/index.html');
              }
            } catch {
              htmlProxyPrewarmPromise = null;
            }
          })();
        }
        return htmlProxyPrewarmPromise;
      };

      server.httpServer?.once('listening', () => {
        void ensureHtmlProxyWarmed();
      });

      server.middlewares.use((req, res, next) => {
        if (req.url && req.url.includes('&amp;')) {
          req.url = req.url.replace(/&amp;/gi, '&');
        }
        const rawUrl = req.url || '';
        const cleanUrl = rawUrl.split('?')[0];

        if (cleanUrl === '/sw.js') {
          const publicSwPath = path.resolve(rootDir, 'public', 'sw.js');
          if (fs.existsSync(publicSwPath)) {
            const stamp = computeWorkspaceRevisionStamp(rootDir);
            const rawSw = fs.readFileSync(publicSwPath, 'utf-8');
            const stampedSw = rawSw
              .replace(
                /const\s+SW_APP_VERSION\s*=\s*['"][^'"]+['"]\s*;/,
                `const SW_APP_VERSION = '${APP_VERSION}';`
              )
              .replace(
                /const\s+SW_BUILD_REVISION\s*=\s*['"][^'"]+['"]\s*;/,
                `const SW_BUILD_REVISION = '${stamp.buildHash}';`
              );
            res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache');
            res.end(stampedSw);
            return;
          }
        }

        if (rawUrl.includes('html-proxy')) {
          void ensureHtmlProxyWarmed().then(
            () => next(),
            () => next()
          );
          return;
        }

        next();
      });
    },
    generateBundle(_options, bundle) {
      for (const item of Object.values(bundle)) {
        if (item.type !== 'chunk') continue;
        // Neutraliser uniquement le chemin de l'URL CDN morte pdfobject embarquée transitivement par jsPDF
        // sans jamais consommer les délimiteurs de chaîne (", ' ou `)
        item.code = item.code.replace(
          /https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/pdfobject\/[A-Za-z0-9._/-]+/g,
          ''
        );
      }
    },
    closeBundle() {
      const distDir = path.resolve(rootDir, 'dist');
      if (!fs.existsSync(distDir)) return;

      const allowedDistEntries = new Set([
        'index.html',
        'assets',
        'sw.js',
        'manifest.webmanifest',
        'pwa-192x192.png',
        'pwa-512x512.png',
        'pwa-maskable-512x512.png',
        'apple-touch-icon.png',
        'favicon.ico',
        'icon.svg',
        'storage_bridge.php',
        '.htaccess',
      ]);

      for (const entry of fs.readdirSync(distDir)) {
        if (!allowedDistEntries.has(entry)) {
          fs.rmSync(path.join(distDir, entry), { recursive: true, force: true });
        }
      }

      const distSwPath = path.join(distDir, 'sw.js');
      if (fs.existsSync(distSwPath)) {
        const stamp = computeWorkspaceRevisionStamp(rootDir);
        const rawSw = fs.readFileSync(distSwPath, 'utf-8');
        const stampedSw = rawSw
          .replace(
            /const\s+SW_APP_VERSION\s*=\s*['"][^'"]+['"]\s*;/,
            `const SW_APP_VERSION = '${APP_VERSION}';`
          )
          .replace(
            /const\s+SW_BUILD_REVISION\s*=\s*['"][^'"]+['"]\s*;/,
            `const SW_BUILD_REVISION = '${stamp.buildHash}';`
          );
        fs.writeFileSync(distSwPath, stampedSw, 'utf-8');
      }

      const htaccessContent = [
        '# Configuration Apache / LiteSpeed — Mes Agendas Autonomes',
        'AddDefaultCharset UTF-8',
        'DirectoryIndex index.html',
        '',
        '<IfModule mod_mime.c>',
        '  AddType application/manifest+json .webmanifest',
        '  AddType application/javascript .js',
        '  AddType text/css .css',
        '  AddType image/svg+xml .svg',
        '  AddType image/x-icon .ico',
        '</IfModule>',
        '',
        '<IfModule mod_deflate.c>',
        '  AddOutputFilterByType DEFLATE text/html text/plain text/css application/javascript application/json application/manifest+json image/svg+xml',
        '</IfModule>',
        '',
      ].join('\n');
      fs.writeFileSync(path.join(distDir, '.htaccess'), htaccessContent, 'utf-8');

      // Miroir dans dist_pret_a_heberger/ (visible et inclus dans le ZIP de téléchargement AI Studio, contrairement à dist/)
      const hostReadyDir = path.resolve(rootDir, 'dist_pret_a_heberger');
      fs.rmSync(hostReadyDir, { recursive: true, force: true });
      fs.mkdirSync(hostReadyDir, { recursive: true });
      for (const entryName of allowedDistEntries) {
        const srcEntry = path.join(distDir, entryName);
        if (fs.existsSync(srcEntry)) {
          fs.cpSync(srcEntry, path.join(hostReadyDir, entryName), { recursive: true });
        }
      }
    },
  };
}

export default defineConfig(({ command }) => {
  const emptyOptionalDepPath = path.resolve(import.meta.dirname, 'src/emptyOptionalDep.ts');
  return {
    base: './',
    plugins: [pwaOfflineBuildPlugin()],
    optimizeDeps: {
      entries: [],
      include: ['jspdf', 'jspdf-autotable', 'papaparse', 'rrule', 'xlsx'],
    },
    build: {
      target: 'es2022',
      minify: false,
      cssMinify: false,
      cssCodeSplit: false,
      modulePreload: false,
      rollupOptions: {
        output: {
          format: 'es' as const,
          compact: false,
          indent: '  ',
        },
      },
    },
    resolve: {
      alias: [
        { find: '@', replacement: path.resolve(import.meta.dirname, '.') },
        {
          find: /^jspdf$/,
          replacement: path.resolve(import.meta.dirname, 'node_modules/jspdf/dist/jspdf.es.js'),
        },
        { find: 'html2canvas', replacement: emptyOptionalDepPath },
        { find: 'dompurify', replacement: emptyOptionalDepPath },
        { find: 'canvg', replacement: emptyOptionalDepPath },
      ],
    },
    server: {
      port: 3000,
      host: '0.0.0.0',
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    preview: {
      port: Number(process.env.PORT) || 3000,
      host: '0.0.0.0',
      allowedHosts: true as const,
    },
  };
});
