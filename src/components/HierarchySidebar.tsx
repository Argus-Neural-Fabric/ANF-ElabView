import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Cpu, Layers, X } from 'lucide-react';
import type { ModuleInstance } from '../ir/types';
import { useI18n } from '../i18n';
import { useAppStore } from '../state/store';

export function HierarchySidebar() {
  const { state, dispatch } = useAppStore();
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [treeExpanded, setTreeExpanded] = useState<Record<string, boolean>>({
    top: true,
    soc_top: true,
  });

  const normalized = query.trim().toLowerCase();

  const matchesSelfOrDescendant = useMemo(() => {
    const map = new Map<string, boolean>();
    const walk = (mod: ModuleInstance): boolean => {
      if (!normalized) {
        map.set(mod.path, true);
        mod.children.forEach(walk);
        return true;
      }
      const alias = state.viewState.aliases[mod.path] ?? '';
      const selfHit =
        mod.name.toLowerCase().includes(normalized) ||
        mod.moduleName.toLowerCase().includes(normalized) ||
        alias.toLowerCase().includes(normalized) ||
        mod.path.toLowerCase().includes(normalized);
      let childHit = false;
      for (const c of mod.children) {
        if (walk(c)) childHit = true;
      }
      const ok = selfHit || childHit;
      map.set(mod.path, ok);
      return ok;
    };
    walk(state.design.root);
    return map;
  }, [state.design.root, state.viewState.aliases, normalized]);

  const toggleTreeRow = (path: string) => {
    setTreeExpanded((prev) => ({ ...prev, [path]: !(prev[path] ?? false) }));
  };

  const renderNode = (mod: ModuleInstance, depth: number) => {
    if (!matchesSelfOrDescendant.get(mod.path)) return null;
    const hasChildren = mod.children.length > 0;
    const isExpanded = normalized ? true : (treeExpanded[mod.path] ?? depth < 2);
    const isSelected = state.selection.modules.includes(mod.path);
    const displayName = state.viewState.aliases[mod.path] || mod.name;
    const isCanvasCollapsed = Boolean(state.viewState.collapsedByPath[mod.path]);

    return (
      <div key={mod.path}>
        <div
          className={`tree-row ${isSelected ? 'selected' : ''}`}
          style={{ paddingLeft: 6 + depth * 14 }}
          onClick={(e) => {
            dispatch({ type: 'SELECT_MODULE', path: mod.path, additive: e.ctrlKey || e.metaKey });
            dispatch({ type: 'REQUEST_FOCUS_MODULE', path: mod.path });
          }}
        >
          {hasChildren ? (
            <button
              className="tree-chevron"
              onClick={(e) => {
                e.stopPropagation();
                toggleTreeRow(mod.path);
              }}
              aria-label={isExpanded ? t('sidebar.collapseTreeNode') : t('sidebar.expandTreeNode')}
            >
              {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            </button>
          ) : (
            <span style={{ width: 16, display: 'inline-block' }} />
          )}

          {hasChildren ? (
            <Layers size={12} style={{ color: isCanvasCollapsed ? 'var(--warn)' : 'var(--accent)', flexShrink: 0 }} />
          ) : (
            <Cpu size={12} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
          )}

          <span className="tree-label" title={`${mod.path} (${mod.moduleName})`}>
            {displayName}
          </span>
          <span className="tree-modtype">{mod.children.length > 0 ? mod.children.length : mod.moduleName}</span>
        </div>

        {hasChildren && isExpanded && mod.children.map((c) => renderNode(c, depth + 1))}
      </div>
    );
  };

  return (
    <aside className="sidebar-left" style={{ width: state.panels.leftWidth }}>
      <div className="panel-header">
        <span>{t('sidebar.hierarchy')}</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-muted)', fontSize: 10 }}>
            {state.design.topPath}
          </span>
          <button
            className="icon-btn"
            onClick={() => dispatch({ type: 'SET_PANEL_LAYOUT', patch: { leftOpen: false } })}
            title={t('quick.toggleLeft')}
            aria-label={t('quick.toggleLeft')}
          >
            <X size={12} />
          </button>
        </div>
      </div>
      <div className="search-box">
        <input
          className="search-input"
          placeholder={t('sidebar.filterPlaceholder')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div className="panel-scroll">{renderNode(state.design.root, 0)}</div>
    </aside>
  );
}
