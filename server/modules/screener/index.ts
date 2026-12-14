import type { ServerModule } from '../../core/types';
import { router } from './routes';

const screener: ServerModule = { id: 'screener', name: 'NSE Screener (CRSI / Rounding / Min CRSI)', router };
export default screener;
