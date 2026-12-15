import type { ServerModule } from '../../core/types';
import { router } from './routes';

const sentiment: ServerModule = { id: 'sentiment', name: 'News Sentiment (FinBERT + Google News)', router };
export default sentiment;
