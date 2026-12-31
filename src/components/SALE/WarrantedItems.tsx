import React, { useEffect, useMemo, useState } from 'react';
import { daysLeft, getWarrantedItems, type WarrantedItem } from '../../services/SALE/warrantedItemsService';

type Filter = 'all' | 'remaining' | 'expired';

/** "10 Jan 2027" from "2027-01-10..." (the date as saved, not moved by the time zone) */
const showDate = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

/**
 * Sales > Warranted items: everything sold with a warranty, which starts on the day of the sale. A phone has the
 * warranty chosen for it at Mobile Stock In, an accessory the warranty of its product. Filter: warranty remaining or expired.
 */
const WarrantedItems: React.FC = () => {
  const [items, setItems] = useState<WarrantedItem[] | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<Filter>('remaining');
  const [search, setSearch] = useState('');

  useEffect(() => {
    getWarrantedItems().then(setItems).catch(() => setError('Could not load the warranted items.'));
  }, []);

  const rows = useMemo(() => (items ?? []).map((i) => ({ ...i, left: daysLeft(i.endsAt) })), [items]);
  const count = (f: Filter) => rows.filter((r) => f === 'all' || (f === 'remaining' ? r.left >= 0 : r.left < 0)).length;
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows
      .filter((r) => filter === 'all' || (filter === 'remaining' ? r.left >= 0 : r.left < 0))
      .filter((r) => !q || [r.customerName, r.productName, r.saleReference, r.imei, r.serialNumber, r.warranty].some((v) => (v ?? '').toLowerCase().includes(q)))
      // still covered: the one ending soonest first; expired: the one that ended last first
      .sort((a, b) => (filter === 'expired' ? b.left - a.left : filter === 'remaining' ? a.left - b.left : b.saleDate.localeCompare(a.saleDate)));
  }, [rows, filter, search]);

  const FILTERS: { key: Filter; label: string }[] = [
    { key: 'remaining', label: 'Warranty remaining' },
    { key: 'expired', label: 'Warranty expired' },
    { key: 'all', label: 'All' },
  ];

  return (
    <div className="card">
      <div className="card-header d-flex align-items-center justify-content-between flex-wrap row-gap-3">
        <div className="position-relative">
          <i className="ti ti-search position-absolute top-50 translate-middle-y text-muted" style={{ left: 12 }}></i>
          <input className="form-control" style={{ width: 300, paddingLeft: 34 }} placeholder="Search customer, product, IMEI or sale"
            value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="btn-group">
          {FILTERS.map((f) => (
            <button key={f.key} type="button" className={`btn btn-sm ${filter === f.key ? 'btn-primary' : 'btn-outline-primary'}`} onClick={() => setFilter(f.key)}>
              {f.label} <span className={`badge ms-1 ${filter === f.key ? 'bg-white text-primary' : 'bg-primary-transparent text-primary'}`}>{count(f.key)}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="card-body p-0">
        {error && <div className="alert alert-danger m-3 py-2">{error}</div>}
        {!items && !error ? (
          <div className="text-center py-5"><div className="spinner-border text-primary" /></div>
        ) : items && (
          <div className="table-responsive">
            <table className="table datanew mb-0">
              <thead className="thead-light">
                <tr><th>Sold on</th><th>Sale</th><th>Customer</th><th>Item</th><th className="text-center">Qty</th><th>Warranty</th><th>Ends on</th><th>Status</th></tr>
              </thead>
              <tbody>
                {shown.length === 0 ? (
                  <tr><td colSpan={8} className="text-center text-muted py-4">
                    {items.length === 0
                      ? 'Nothing sold with a warranty yet. Choose a warranty for a phone at Mobile Stock In, or for an accessory in its product.'
                      : 'Nothing here for this filter.'}
                  </td></tr>
                ) : shown.map((r, n) => (
                  <tr key={`${r.saleId}-${r.productId}-${r.serialNumber ?? r.imei ?? n}`}>
                    <td className="text-nowrap">{showDate(r.saleDate)}</td>
                    <td className="text-nowrap">{r.saleReference}</td>
                    <td>{r.customerName || '-'}</td>
                    <td>
                      <div className="fw-medium">{r.productName}</div>
                      {(r.imei || r.serialNumber) && <small className="text-muted">{r.imei ? `IMEI ${r.imei}` : `Serial ${r.serialNumber}`}{r.color ? ` · ${r.color}` : ''}</small>}
                    </td>
                    <td className="text-center">{r.quantity}</td>
                    <td>{r.warranty}</td>
                    <td className="text-nowrap">{showDate(r.endsAt)}</td>
                    <td className="text-nowrap">
                      {r.left >= 0
                        ? <span className={`badge ${r.left <= 30 ? 'bg-warning' : 'bg-success'}`}>{r.left === 0 ? 'Ends today' : `${r.left} day${r.left === 1 ? '' : 's'} left`}</span>
                        : <span className="badge bg-danger">Expired {-r.left} day{r.left === -1 ? '' : 's'} ago</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default WarrantedItems;
