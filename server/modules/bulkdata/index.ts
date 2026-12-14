import type { ServerModule } from '../../core/types';
import { router, warmAllCachesAtBoot } from './routes';

const bulkdata: ServerModule = {
  id: 'bulkdata',
  name: 'Bulk Data (global + NSE CSV exporter)',
  router,
  onStart: () => warmAllCachesAtBoot(),
};
export default bulkdata;
