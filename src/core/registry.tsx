// ERP frontend module registry.
//
// A "host" is one mounted React page. A "module" is one sidebar item that opens a host
// (several items can share one host, e.g. the 3 screener scans share one Screener host,
// so scan results survive while you switch between them).
//
// Add a new module:
//   1. Make src/modules/<name>/<Name>Module.tsx (default export, props: HostProps)
//   2. Add a host below and one or more sidebar items in `modules`.
//   3. Server routes (if any): server/modules/<name>/index.ts + server/modules/index.ts.
import React from 'react';
import ScreenerModule, { ScreenerTab } from '../modules/screener/ScreenerModule';
import BulkDataModule from '../modules/bulkdata/BulkDataModule';
import SentimentModule from '../modules/sentiment/SentimentModule';
import VacanciesModule from '../modules/vacancies/VacanciesModule';

export interface HostProps {
  activeModuleId: string;                 // which sidebar item is selected (only for this host)
  navigate: (moduleId: string) => void;   // open another sidebar item
}

export interface ErpHost { id: string; render: (p: HostProps) => React.ReactNode; }
export interface ErpModule { id: string; label: string; icon: string; group: string; host: string; description: string; }

export const hosts: ErpHost[] = [
  {
    id: 'screener',
    render: ({ activeModuleId, navigate }) => (
      <ScreenerModule
        activeTab={activeModuleId as ScreenerTab}
        onTabChange={(t) => navigate(t)}
      />
    ),
  },
  { id: 'bulkdata', render: () => <BulkDataModule /> },
  { id: 'sentiment', render: () => <SentimentModule /> },
  { id: 'vacancies', render: () => <VacanciesModule /> },
];

export const modules: ErpModule[] = [
  { id: 'crsi',     label: 'ConnorsRSI Screener', icon: '📊', group: 'Screeners', host: 'screener', description: 'CRSI(3,2,100) + ADX + EMA200 gate backtest' },
  { id: 'crsilow',  label: 'Min CRSI Ever',       icon: '📉', group: 'Screeners', host: 'screener', description: 'CRSI near its 5 lowest-ever readings' },
  { id: 'rounding', label: 'Weekly Rounding Bottom', icon: '🥣', group: 'Screeners', host: 'screener', description: 'Weekly saucer + volume-MA U shape' },
  { id: 'sentiment', label: 'News Sentiment (FinBERT)', icon: '📰', group: 'Screeners', host: 'sentiment', description: 'FinBERT score on Google News headlines' },
  { id: 'bulkdata', label: 'Bulk Data',           icon: '🗄️', group: 'Data',      host: 'bulkdata', description: 'Global + NSE bulk CSV exporter' },
  { id: 'vacancies', label: 'Govt Vacancies',      icon: '🏛️', group: 'Personal',  host: 'vacancies', description: 'Sarkari vacancies (PSC / Central / Other) from the vacancy scanner' },
];
