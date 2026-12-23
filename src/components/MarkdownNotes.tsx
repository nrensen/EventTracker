import { useMemo, useState } from 'react';
import { marked } from 'marked';
import type { Site, SiteNotePage } from '../types/config';

marked.setOptions({
  breaks: true,
  gfm: true,
});

export function getSiteNotePages(site: Pick<Site, 'notes' | 'notePages'>): SiteNotePage[] {
  if (site.notePages && site.notePages.length > 0) {
    return site.notePages;
  }
  if (site.notes?.trim()) {
    return [{ id: 'notes', title: 'Notes', content: site.notes }];
  }
  return [];
}

interface MarkdownNotesProps {
  content: string;
}

export function MarkdownNotes({ content }: MarkdownNotesProps) {
  const html = useMemo(() => {
    const parsed = marked.parse(content, { async: false });
    return typeof parsed === 'string' ? parsed : '';
  }, [content]);

  return (
    <div
      className="markdown-notes"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

interface SiteNotesEditorProps {
  pages: SiteNotePage[];
  onChange: (pages: SiteNotePage[]) => void;
}

export function SiteNotesEditor({ pages, onChange }: SiteNotesEditorProps) {
  const [mode, setMode] = useState<'write' | 'preview'>('write');
  const [activePageId, setActivePageId] = useState<string | null>(null);
  const [showHelp, setShowHelp] = useState(false);

  const activePage =
    pages.find((p) => p.id === activePageId) ?? pages[0] ?? null;

  function addPage() {
    const id = `note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const nextPage: SiteNotePage = {
      id,
      title: pages.length === 0 ? 'Setup' : `Page ${pages.length + 1}`,
      content: '',
    };
    onChange([...pages, nextPage]);
    setActivePageId(id);
    setMode('write');
  }

  function updateActivePage(patch: Partial<SiteNotePage>) {
    if (!activePage) return;
    onChange(pages.map((p) => (p.id === activePage.id ? { ...p, ...patch } : p)));
  }

  function removePage(id: string) {
    const next = pages.filter((p) => p.id !== id);
    onChange(next);
    if (activePageId === id) {
      setActivePageId(next[0]?.id ?? null);
    }
  }

  return (
    <div className="notes-editor">
      <div className="notes-editor-header">
        <span className="pane-label">Notes (Markdown)</span>
        <div className="notes-editor-tabs" role="tablist" aria-label="Notes editor mode">
          <button type="button" className="small" onClick={addPage}>
            + Add Page
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'write'}
            className={`small${mode === 'write' ? ' active' : ''}`}
            onClick={() => setMode('write')}
          >
            Edit
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'preview'}
            className={`small${mode === 'preview' ? ' active' : ''}`}
            onClick={() => setMode('preview')}
          >
            Preview
          </button>
          <button
            type="button"
            className="small"
            aria-label="Markdown help"
            title="Markdown formatting guide"
            onClick={() => setShowHelp(true)}
          >
            ?
          </button>
        </div>
      </div>

      {activePage ? (
        <div className="notes-pages-body">
          <div className="notes-page-tabs" role="tablist" aria-label="Note pages">
            {pages.map((page) => (
              <button
                key={page.id}
                type="button"
                role="tab"
                aria-selected={page.id === activePage.id}
                className={`small notes-page-tab${page.id === activePage.id ? ' active' : ''}`}
                onClick={() => setActivePageId(page.id)}
              >
                {page.title || 'Untitled'}
              </button>
            ))}
          </div>
          <div className="notes-page-title-row">
            <input
              type="text"
              placeholder="Tab title (e.g. Setup, Operation, Packup)"
              value={activePage.title}
              onChange={(e) => updateActivePage({ title: e.target.value })}
            />
            <button
              type="button"
              className="danger small"
              aria-label={`Remove ${activePage.title || 'note page'}`}
              onClick={() => removePage(activePage.id)}
            >
              ×
            </button>
          </div>
          {mode === 'write' ? (
            <textarea
              rows={15}
              className="notes-textarea"
              placeholder="Setup and operation notes (supports Markdown: headings, lists, **bold**, *italic*, tables)..."
              value={activePage.content}
              onChange={(e) => updateActivePage({ content: e.target.value })}
            />
          ) : (
            <div className="notes-preview-box">
              {activePage.content.trim() ? (
                <MarkdownNotes content={activePage.content} />
              ) : (
                <p className="muted" style={{ margin: 0 }}>
                  Nothing to preview yet. Switch to Edit to add notes.
                </p>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="notes-preview-box notes-empty-state">
          <p className="muted" style={{ margin: 0 }}>
            No note pages yet. Click <strong>+ Add Page</strong> to add tabs like Setup, Operation, or Packup.
          </p>
        </div>
      )}

      {showHelp && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="markdown-help-title"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowHelp(false);
          }}
        >
          <div
            className="modal-card"
            style={{ maxWidth: '520px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2 id="markdown-help-title">Markdown Quick Guide</h2>
              <button
                type="button"
                className="modal-close-btn"
                aria-label="Close"
                onClick={() => setShowHelp(false)}
              >
                ×
              </button>
            </div>
            <div className="modal-body">
              <div className="markdown-notes">
                <table>
                  <thead>
                    <tr>
                      <th>Formatting</th>
                      <th>What to type</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Heading</td>
                      <td><code># Title</code> / <code>## Section</code></td>
                    </tr>
                    <tr>
                      <td>Bold / Italic</td>
                      <td><code>**bold**</code> / <code>*italic*</code></td>
                    </tr>
                    <tr>
                      <td>Bullet list</td>
                      <td><code>- Item one</code></td>
                    </tr>
                    <tr>
                      <td>Numbered list</td>
                      <td><code>1. First step</code></td>
                    </tr>
                    <tr>
                      <td>Link</td>
                      <td><code>[Label](https://example.com)</code></td>
                    </tr>
                    <tr>
                      <td>Inline code</td>
                      <td><code>`text`</code></td>
                    </tr>
                    <tr>
                      <td>Quote / callout</td>
                      <td><code>&gt; Important note</code></td>
                    </tr>
                    <tr>
                      <td>Divider</td>
                      <td><code>---</code></td>
                    </tr>
                    <tr>
                      <td>Table</td>
                      <td><code>| Col A | Col B |</code></td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
