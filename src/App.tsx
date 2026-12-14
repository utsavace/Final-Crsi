// Trading ERP shell: sidebar + module hosts. Modules are listed in src/core/registry.tsx.
import React, { useEffect, useState } from 'react';
import { hosts, modules } from './core/registry';

const STORAGE_KEY = 'erp.activeModule';

function initialModule(): string {
  const fromHash = window.location.hash.replace('#', '');
  if (modules.some(m => m.id === fromHash)) return fromHash;
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved && modules.some(m => m.id === saved)) return saved;
  return modules[0].id;
}

export default function App() {
  const [activeId, setActiveId] = useState<string>(initialModule);
  const [collapsed, setCollapsed] = useState(false);
  // Hosts are mounted on first open and then kept alive (hidden), so a running scan
  // or download keeps going when you switch to another module.
  const [opened, setOpened] = useState<Set<string>>(() => new Set());

  const active = modules.find(m => m.id === activeId) ?? modules[0];
  const lastIdByHost = React.useRef<Record<string, string>>({});
  lastIdByHost.current[active.host] = active.id;

  useEffect(() => {
    setOpened(prev => (prev.has(active.host) ? prev : new Set(prev).add(active.host)));
    localStorage.setItem(STORAGE_KEY, active.id);
    if (window.location.hash !== '#' + active.id) history.replaceState(null, '', '#' + active.id);
  }, [active.id, active.host]);

  useEffect(() => {
    const onHash = () => {
      const id = window.location.hash.replace('#', '');
      if (modules.some(m => m.id === id)) setActiveId(id);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const groups = Array.from(new Set(modules.map(m => m.group)));

  return (
    <div style={{ display: 'flex', height: '100vh', background: '#0b0d13', color: '#f1f5f9' }}>
      <aside style={{ width: collapsed ? 56 : 232, flexShrink: 0, background: '#0d1018', borderRight: '1px solid #1a1d2a', display: 'flex', flexDirection: 'column', transition: 'width 0.15s' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 12px', borderBottom: '1px solid #1a1d2a' }}>
          <button onClick={() => setCollapsed(c => !c)} title="Collapse"
            style={{ width: 32, height: 32, borderRadius: 8, border: 'none', cursor: 'pointer', background: 'linear-gradient(135deg, #6366f1, #14b8a6)', color: 'white', fontWeight: 700, fontSize: 12, flexShrink: 0 }}>
            ERP
          </button>
          {!collapsed && (
            <div style={{ lineHeight: 1.2 }}>
              <div style={{ fontSize: 14, fontWeight: 700 }}>Trading ERP</div>
              <div style={{ fontSize: 10, color: '#64748b' }}>{modules.length} modules</div>
            </div>
          )}
        </div>
        <nav style={{ flex: 1, overflowY: 'auto', padding: '8px 6px' }}>
          {groups.map(g => (
            <div key={g} style={{ marginBottom: 10 }}>
              {!collapsed && <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#475569', padding: '8px 10px 4px' }}>{g}</div>}
              {modules.filter(m => m.group === g).map(m => {
                const on = m.id === active.id;
                return (
                  <button key={m.id} onClick={() => setActiveId(m.id)} title={m.description}
                    style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', marginBottom: 2, borderRadius: 8, border: 'none', cursor: 'pointer', textAlign: 'left',
                      background: on ? 'rgba(99,102,241,0.15)' : 'transparent', color: on ? '#f1f5f9' : '#94a3b8', fontSize: 13, fontWeight: on ? 600 : 500 }}>
                    <span style={{ fontSize: 15, width: 20, textAlign: 'center' }}>{m.icon}</span>
                    {!collapsed && <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.label}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
        {!collapsed && <div style={{ fontSize: 10, color: '#334155', padding: 12, borderTop: '1px solid #1a1d2a' }}>Educational use only. Not investment advice.</div>}
      </aside>

      <div style={{ flex: 1, minWidth: 0, overflowY: 'auto' }}>
        {hosts.map(h => opened.has(h.id) || h.id === active.host ? (
          <div key={h.id} style={{ display: h.id === active.host ? 'block' : 'none' }}>
            {h.render({ activeModuleId: lastIdByHost.current[h.id] ?? modules.find(m => m.host === h.id)!.id, navigate: setActiveId })}
          </div>
        ) : null)}
      </div>
    </div>
  );
}
