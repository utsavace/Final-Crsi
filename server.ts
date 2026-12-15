// Trading ERP — single server for all modules (Express + Vite/React).
import 'dotenv/config';
import express from 'express';
import path from 'path';
import { serverModules } from './server/modules';
import { barCacheSize, clearBarCache } from './server/core/barCache';
import { yahooStatus } from './server/core/yahoo';

// Keep the ERP alive if one module has an unhandled async error (Node would otherwise exit,
// and the browser would then get an empty reply for every module).
process.on('unhandledRejection', (err) => console.error('[ERP] unhandledRejection:', err));
process.on('uncaughtException', (err) => console.error('[ERP] uncaughtException:', err));

const app = express();
const PORT = process.env.PORT ? Number(process.env.PORT) : 3000;
app.use(express.json({ limit: '5mb' }));

// Core ERP endpoints
app.get('/api/erp/health', (_req, res) => {
  res.json({ ok: true, modules: serverModules.map(m => m.id), barCache: barCacheSize() });
});
app.get('/api/erp/yahoo-status', (_req, res) => res.json(yahooStatus()));
app.post('/api/erp/cache/clear', (_req, res) => { clearBarCache(); res.json({ ok: true }); });

for (const m of serverModules) {
  app.use(m.router);
  console.log(`[ERP] module loaded: ${m.name}`);
}

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => res.sendFile(path.join(distPath, 'index.html')));
  }
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[ERP] Trading ERP running on http://localhost:${PORT}`);
    for (const m of serverModules) {
      if (!m.onStart) continue;
      Promise.resolve(m.onStart()).catch(err => console.error(`[ERP] ${m.id} onStart failed:`, err));
    }
  });
}

startServer();
