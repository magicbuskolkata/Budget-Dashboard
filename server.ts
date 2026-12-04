import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

const DEFAULT_ALLOWED_ORIGINS = [
  'https://magicbuskolkata.github.io',
  'http://localhost:3000',
  'http://localhost:4173',
  'http://localhost:5173',
  'http://127.0.0.1:3000',
];

const configuredOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

const allowedOriginSet = new Set([...DEFAULT_ALLOWED_ORIGINS, ...configuredOrigins]);

function isOriginAllowed(origin: string | undefined): boolean {
  if (!origin) return true;
  const cleanOrigin = origin.replace(/\/+$/, '');
  if (allowedOriginSet.has(cleanOrigin)) return true;
  // Allow AI Studio Cloud Run dev/preview host origins during development
  if (/^https:\/\/ais-(dev|pre)-[a-z0-9-]+\.run\.app$/i.test(cleanOrigin)) return true;
  return false;
}

app.use('/api', (req, res, next) => {
  const requestOrigin = req.headers.origin;
  if (requestOrigin && isOriginAllowed(requestOrigin)) {
    res.setHeader('Access-Control-Allow-Origin', requestOrigin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    if (requestOrigin && !isOriginAllowed(requestOrigin)) {
      return res.status(403).json({ error: `CORS origin not allowed: ${requestOrigin}` });
    }
    return res.status(204).end();
  }

  if (requestOrigin && !isOriginAllowed(requestOrigin)) {
    return res.status(403).json({ error: `CORS origin not allowed: ${requestOrigin}` });
  }

  return next();
});

app.use(express.json({ limit: '15mb' }));

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    app: 'Magic Bus Budget Monitoring System',
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/config', (_req, res) => {
  res.json({
    defaultDriveFolderId: process.env.VITE_GDRIVE_FOLDER_ID || '112eWkpJaq_W3FOxvDN_pWYEkBVRW-KID',
    appsScriptUrl:
      process.env.VITE_APPS_SCRIPT_URL ||
      'https://script.google.com/macros/s/AKfycbx90uwVWdNED1TmW1txLi4FEZS-Nq1DyHKIEEzcQO1nYA6CkqZuF_Ad6pb6GJuekxT3bQ/exec',
    autoRefreshMinutes: 1,
  });
});

app.get('/api/apps-script-proxy', async (req, res) => {
  const baseAppsScriptUrl =
    (process.env.VITE_APPS_SCRIPT_URL || '').trim() ||
    'https://script.google.com/macros/s/AKfycbx90uwVWdNED1TmW1txLi4FEZS-Nq1DyHKIEEzcQO1nYA6CkqZuF_Ad6pb6GJuekxT3bQ/exec';

  const action = String(req.query.action || 'manifest').toLowerCase().trim();
  if (!['health', 'manifest', 'file'].includes(action)) {
    return res.status(400).json({ ok: false, error: 'Unsupported action.' });
  }

  const targetUrl = new URL(baseAppsScriptUrl);
  targetUrl.searchParams.set('action', action);
  if (action === 'file') {
    const fileId = String(req.query.fileId || '').trim();
    if (!/^[a-zA-Z0-9_-]{10,128}$/.test(fileId)) {
      return res.status(400).json({ ok: false, error: 'Invalid fileId.' });
    }
    targetUrl.searchParams.set('fileId', fileId);
  }
  if (String(req.query.nocache || '') === '1') {
    targetUrl.searchParams.set('nocache', '1');
  }
  targetUrl.searchParams.set('t', String(Date.now()));

  try {
    const upstream = await fetch(targetUrl.toString(), {
      method: 'GET',
      redirect: 'follow',
    });
    const text = (await upstream.text()).trim();
    if (!upstream.ok) {
      return res.status(502).json({
        ok: false,
        code: 'UPSTREAM_HTTP',
        error: `Apps Script returned HTTP ${upstream.status}. Verify deployment is set to "Execute as: Me" and "Who has access: Anyone".`,
      });
    }
    if (!text || text.startsWith('<')) {
      return res.status(502).json({
        ok: false,
        code: 'HTML_RESPONSE',
        error:
          'Your Google Apps Script Web App is still serving legacy HTML (HtmlService) instead of JSON data. Update Code.gs in Google Apps Script with the JSON doGet() code and deploy a NEW version ("Execute as: Me", "Who has access: Anyone").',
      });
    }
    const parsed = JSON.parse(text);
    return res.json(parsed);
  } catch (err) {
    return res.status(502).json({
      ok: false,
      code: 'PROXY_ERROR',
      error: err instanceof Error ? err.message : 'Unable to query Apps Script gateway.',
    });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    const serveStatic = process.env.SERVE_STATIC === 'true' && fs.existsSync(distPath);
    if (serveStatic) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    } else {
      app.get('/', (_req, res) => {
        res.json({
          ok: true,
          service: 'Magic Bus Budget Monitoring System API',
          endpoints: ['/api/health', '/api/config', '/api/apps-script-proxy'],
        });
      });
    }
  }

  app.listen(PORT, HOST, () => {
    console.log(`Magic Bus Budget Monitoring System running on http://${HOST}:${PORT}`);
  });
}

startServer();
