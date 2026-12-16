// ERP server module registry. To add a module: create server/modules/<name>/index.ts
// exporting a ServerModule, then add it to this list.
import type { ServerModule } from '../core/types';
import screener from './screener';
import bulkdata from './bulkdata';
import sentiment from './sentiment';
import vacancies from './vacancies';

export const serverModules: ServerModule[] = [screener, bulkdata, sentiment, vacancies];
