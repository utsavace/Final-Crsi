import type { ServerModule } from '../../core/types';
import { router } from './routes';

const vacancies: ServerModule = { id: 'vacancies', name: 'Govt Vacancies (Python vacancy scanner)', router };
export default vacancies;
