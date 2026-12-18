import React, { useCallback, useEffect, useState } from 'react';
import { draftService, DraftSummary } from '../../utils/quotationDrafts';

const money = (n: number) => `Rs ${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** saved as UTC: a time without a zone is read as UTC */
const when = (iso: string | null) => (iso ? new Date(/(Z|[+-]\d\d:\d\d)$/.test(iso) ? iso : iso + 'Z').toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');

interface Props {
  /** open these drafts on the quotation form: one = open / continue it, several = merge them into one quotation */
  onOpen: (draftIds: number[]) => void;
  /** bumped by the page after a draft is saved or merged, so the list reloads */
  refreshKey: number;
  onCount?: (open: number) => void;
}

/**
 * Sales > Quotations > Draft Quotations: the quotations saved as drafts (no number yet), e.g. one per floor of a house.
 * Tick the drafts of the same house and merge them into one final quotation (it gets the next number when submitted).
 */
const QuotationDraftsPanel: React.FC<Props> = ({ onOpen, refreshKey, onCount }) => {
  const [drafts, setDrafts] = useState<DraftSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [showMerged, setShowMerged] = useState(false);
  const [search, setSearch] = useState('');
  const [deleting, setDeleting] = useState<DraftSummary | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const list = await draftService.list(showMerged);
      setDrafts(list);
      onCount?.(list.filter((d) => d.status === 'Open').length);
      setSelected((sel) => new Set([...sel].filter((id) => list.some((d) => d.id === id && d.status === 'Open'))));
    } catch (err: any) { setError(err?.response?.data?.message || 'Could not load the draft quotations.'); }
    setLoading(false);
  }, [showMerged]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load, refreshKey]);

  const s = search.trim().toLowerCase();
  const shown = drafts.filter((d) => !s || d.name.toLowerCase().includes(s) || (d.customerName || '').toLowerCase().includes(s));
  const open = shown.filter((d) => d.status === 'Open');
  const picked = drafts.filter((d) => selected.has(d.id));
  const toggle = (id: number, on: boolean) => setSelected((prev) => { const n = new Set(prev); if (on) n.add(id); else n.delete(id); return n; });
  const allTicked = open.length > 0 && open.every((d) => selected.has(d.id));

  const remove = async () => {
    if (!deleting) return;
    try { await draftService.remove(deleting.id); setDeleting(null); load(); }
    catch (err: any) { setError(err?.response?.data?.message || 'Could not delete the draft.'); setDeleting(null); }
  };

  return (
    <div className="card">
      <div className="card-header d-flex align-items-center justify-content-between flex-wrap row-gap-3">
        <div className="search-set">
          <div className="search-input">
            <a href="#" className="btn btn-searchset" onClick={(e) => e.preventDefault()}><i className="ti ti-search fs-14"></i></a>
            <input type="text" className="form-control" placeholder="Search draft name or customer" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </div>
        <div className="d-flex align-items-center flex-wrap gap-2">
          <div className="form-check form-switch mb-0 me-2">
            <input className="form-check-input" type="checkbox" id="drafts-show-merged" checked={showMerged} onChange={(e) => setShowMerged(e.target.checked)} />
            <label className="form-check-label" htmlFor="drafts-show-merged">Show merged drafts</label>
          </div>
          <button type="button" className="btn btn-primary" disabled={picked.length === 0} onClick={() => onOpen(picked.map((d) => d.id))}
            title="Combine the ticked drafts into one quotation; it gets its quotation number when you submit it as final">
            <i className="ti ti-arrows-join me-1"></i>
            {picked.length > 1 ? `Merge ${picked.length} drafts into final quotation` : picked.length === 1 ? 'Make final quotation from draft' : 'Merge selected into final quotation'}
          </button>
        </div>
      </div>
      <div className="card-body p-0">
        <div className="alert alert-light border-0 rounded-0 mb-0 py-2 small">
          <i className="ti ti-info-circle me-1"></i>
          Drafts have no quotation number yet. Tick the drafts of the same house (e.g. ground, first and second floor) and press
          <b> Merge into final quotation</b>: their products are combined on one quotation (the same product's quantities are added up),
          which gets the next quotation number when you submit it as final. The merged drafts are then kept as history.
        </div>
        {error && <div className="alert alert-danger m-3 py-2">{error}</div>}
        {loading ? (
          <div className="text-center p-4"><div className="spinner-border text-primary" role="status" /></div>
        ) : shown.length === 0 ? (
          <div className="text-center text-muted p-4">
            {drafts.length === 0 ? 'No draft quotations. On the quotation form, use "Submit quotation as draft" to save one here.' : 'No draft matches the search.'}
          </div>
        ) : (
          <div className="table-responsive">
            <table className="table datatable mb-0">
              <thead className="thead-light">
                <tr>
                  <th style={{ width: 40 }}>
                    <input type="checkbox" className="form-check-input" checked={allTicked} disabled={open.length === 0} title="Tick all open drafts"
                      onChange={(e) => setSelected(e.target.checked ? new Set(open.map((d) => d.id)) : new Set())} />
                  </th>
                  <th>Draft name</th>
                  <th>Customer</th>
                  <th className="text-end">Lines</th>
                  <th className="text-end">Total</th>
                  <th>Made by</th>
                  <th>Last saved</th>
                  <th>Status</th>
                  <th className="no-sort"></th>
                </tr>
              </thead>
              <tbody>
                {shown.map((d) => (
                  <tr key={d.id} className={d.status === 'Merged' ? 'text-muted' : ''}>
                    <td>
                      {d.status === 'Open' && <input type="checkbox" className="form-check-input" checked={selected.has(d.id)} onChange={(e) => toggle(d.id, e.target.checked)} />}
                    </td>
                    <td className="fw-medium">{d.name}</td>
                    <td>{d.customerName || <span className="text-muted">-</span>}</td>
                    <td className="text-end">{d.itemCount}</td>
                    <td className="text-end">{money(d.grandTotal)}</td>
                    <td>{d.createdByName || '-'}</td>
                    <td>{when(d.updatedAt)}</td>
                    <td>
                      {d.status === 'Open'
                        ? <span className="badge badge-soft-warning">Draft</span>
                        : <span className="badge badge-soft-secondary" title={when(d.mergedAt)}>Merged into {d.mergedInto}</span>}
                    </td>
                    <td className="text-end text-nowrap">
                      {d.status === 'Open' && (
                        <>
                          <a className="btn btn-sm btn-outline-primary me-2 btn-action" href="#" title="Open the draft to continue it, save it again or submit it as final"
                            onClick={(e) => { e.preventDefault(); onOpen([d.id]); }}>Open</a>
                          <a className="btn btn-sm btn-outline-danger btn-action" href="#" title="Delete" onClick={(e) => { e.preventDefault(); setDeleting(d); }}>Delete</a>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {deleting && (
        <div className="modal fade show d-block" tabIndex={-1} style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content">
              <div className="modal-header">
                <h4 className="modal-title">Delete draft</h4>
                <button type="button" className="btn-close" onClick={() => setDeleting(null)} />
              </div>
              <div className="modal-body">Delete the draft quotation <b>{deleting.name}</b>?</div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setDeleting(null)}>Cancel</button>
                <button type="button" className="btn btn-danger" onClick={remove}>Delete</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default QuotationDraftsPanel;
