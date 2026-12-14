import type { Router } from 'express';

// Every ERP server module exports one of these. Add it to server/modules/index.ts.
export interface ServerModule {
  id: string;                 // unique, e.g. 'screener'
  name: string;               // shown in logs
  router: Router;             // its /api/... routes (paths must not clash with other modules)
  onStart?: () => void | Promise<void>; // optional background job after the server starts
}
