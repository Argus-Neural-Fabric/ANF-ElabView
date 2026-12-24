import { useEffect, useMemo, useRef } from 'react';
import { ExternalLink, FileCode2, X } from 'lucide-react';
import { useI18n } from '../i18n';
import { useAppStore } from '../state/store';

const SV_KEYWORDS = /\b(module|endmodule|interface|endinterface|modport|package|endpackage|import|parameter|localparam|input|output|inout|logic|typedef|struct|packed|genvar|generate|endgenerate|for|begin|end|always_ff|if|else|posedge|negedge|int)\b/g;

function highlightSvLine(line: string): React.ReactNode {
  const commentIdx = line.indexOf('//');
  const codePart = commentIdx >= 0 ? line.slice(0, commentIdx) : line;
  const commentPart = commentIdx >= 0 ? line.slice(commentIdx) : '';

  const parts: React.ReactNode[] = [];
  let last = 0;
  SV_KEYWORDS.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = SV_KEYWORDS.exec(codePart)) !== null) {
    if (match.index > last) parts.push(codePart.slice(last, match.index));
    parts.push(
      <span key={match.index} className="sv-kw">
        {match[0]}
      </span>
    );
    last = match.index + match[0].length;
  }
  if (last < codePart.length) parts.push(codePart.slice(last));
  if (commentPart) {
    parts.push(
      <span key="cmt" className="sv-comment">
        {commentPart}
      </span>
    );
  }
  return parts;
}

export function SourceDrawer() {
  const { state, dispatch } = useAppStore();
  const { t } = useI18n();
  const hlRef = useRef<HTMLDivElement>(null);

  const file = state.sourceDrawer.file ? state.design.sources[state.sourceDrawer.file] : null;
  const lines = useMemo(() => (file ? file.content.split('\n') : []), [file]);

  useEffect(() => {
    if (state.sourceDrawer.open && hlRef.current) {
      hlRef.current.scrollIntoView({ block: 'center' });
    }
  }, [state.sourceDrawer.open, state.sourceDrawer.file, state.sourceDrawer.line]);

  if (!state.panels.bottomOpen) return null;

  const openInIde = () => {
    if (!file) return;
    const rootClean = state.viewState.workspaceRootPath.replace(/\\/g, '/').replace(/\/$/, '');
    const resolved = state.viewState.ideUriTemplate
      .replace('{root}', rootClean || 'WORKSPACE_ROOT')
      .replace('{file}', file.path)
      .replace('{line}', String(state.sourceDrawer.line))
      .replace('{col}', '1');
    window.open(resolved, '_blank', 'noopener,noreferrer');
    dispatch({
      type: 'SHOW_TOAST',
      text: rootClean
        ? t('toast.ideOpening', { file: file.path, line: state.sourceDrawer.line })
        : t('toast.ideTip'),
      tone: rootClean ? 'info' : 'warn',
    });
  };

  return (
    <section className="source-drawer" style={{ height: state.panels.bottomHeight }}>
      <div className="source-header">
        <div className="source-title">
          <FileCode2 size={14} style={{ color: 'var(--accent)' }} />
          <span>{state.sourceDrawer.file ?? t('source.noFile')}</span>
          <span style={{ color: 'var(--text-muted)' }}>:{state.sourceDrawer.line}</span>
          {state.sourceDrawer.modulePath && (
            <span className="brand-tag">{state.sourceDrawer.modulePath}</span>
          )}
        </div>
        <div className="toolbar-group">
          <button className="chip-btn" onClick={openInIde} disabled={!file}>
            <ExternalLink size={12} />
            {t('source.openVsCode')}
          </button>
          <button
            className="chip-btn"
            onClick={() => dispatch({ type: 'CLOSE_SOURCE' })}
            aria-label={t('source.closeAria')}
          >
            <X size={13} />
          </button>
        </div>
      </div>

      <div className="source-body">
        {!file ? (
          <div style={{ padding: 14, color: 'var(--text-muted)' }}>
            {t('source.notEmbedded')}
          </div>
        ) : (
          lines.map((line, idx) => {
            const lineNum = idx + 1;
            const isTarget = lineNum === state.sourceDrawer.line;
            return (
              <div
                key={lineNum}
                ref={isTarget ? hlRef : null}
                className={`code-line ${isTarget ? 'highlight' : ''}`}
              >
                <span className="line-num">{lineNum}</span>
                <span>{highlightSvLine(line)}</span>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
