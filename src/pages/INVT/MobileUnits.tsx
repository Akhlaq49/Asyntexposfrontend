import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getDeviceUnits, type DeviceUnit } from '../../services/INVT/mobileStockService';
import { apiError } from '../../services/PRCH/purchasePaymentService';
import RemoveFromStockModal from '../../components/INVT/RemoveFromStockModal';

const money = (n: number) => `Rs ${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const STATUS: Record<string, { label: string; cls: string }> = {
  InStock: { label: 'In stock', cls: 'bg-success' },
  Sold: { label: 'Sold', cls: 'bg-secondary' },
  Returned: { label: 'Returned', cls: 'bg-warning text-dark' },
  Removed: { label: 'Removed (loss)', cls: 'bg-danger' },
};

/**
 * Products > Phones (IMEI) tab: every phone received with Mobile Stock In, by serial / IMEI (one line per phone; the
 * Products tab has one line per model). embedded: shown inside the Products page (no page header); productId: only the
 * phones of that product.
 */
const MobileUnits: React.FC<{ embedded?: boolean; productId?: number; productName?: string; onAllPhones?: () => void }> = ({ embedded = false, productId, productName, onAllPhones }) => {
  const [units, setUnits] = useState<DeviceUnit[]>([]);
  const [status, setStatus] = useState('InStock');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<DeviceUnit | null>(null);
  // the phone being taken out of stock (Remove from stock)
  const [removing, setRemoving] = useState<DeviceUnit | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(async () => {
      setLoading(true);
      try {
        setUnits(await getDeviceUnits({ status: status || undefined, search: search.trim() || undefined, productId }));
        setError(null);
      } catch (e) {
        setError(apiError(e, 'The phones could not be loaded.'));
      } finally {
        setLoading(false);
      }
    }, 250);
    return () => window.clearTimeout(t);
  }, [status, search, productId]);

  const totals = useMemo(() => ({
    count: units.length,
    cost: units.reduce((s, u) => s + u.purchaseCost, 0),
    value: units.reduce((s, u) => s + u.salePrice, 0),
  }), [units]);

  return (
    <>
      {embedded ? (
        <div className="d-flex align-items-center justify-content-between flex-wrap gap-2 mb-3">
          <div>
            {productId
              ? <span className="fw-semibold">Phones of {productName ?? 'this product'} <a href="#" className="ms-2 small" onClick={(e) => { e.preventDefault(); onAllPhones?.(); }}>Show all phones</a></span>
              : <span className="text-muted">Every phone received, one line per phone with its IMEI</span>}
          </div>
          <Link to="/mobile-stock-in" className="btn btn-primary"><i className="ti ti-device-mobile-plus me-1"></i>Mobile Stock In</Link>
        </div>
      ) : (
      <div className="page-header">
        <div className="add-item d-flex">
          <div className="page-title">
            <h4 className="fw-bold">Phones (IMEI)</h4>
            <h6>Every phone received, with its serial number and IMEI</h6>
          </div>
        </div>
        <div className="page-btn">
          <Link to="/mobile-stock-in" className="btn btn-primary"><i className="ti ti-device-mobile-plus me-1"></i>Mobile Stock In</Link>
        </div>
      </div>
      )}

      <div className="row mb-3">
        {[
          { label: status ? `${STATUS[status]?.label ?? status} phones` : 'Phones', value: String(totals.count), icon: 'ti-device-mobile' },
          { label: 'Purchase cost', value: money(totals.cost), icon: 'ti-shopping-bag' },
          { label: 'At sale price', value: money(totals.value), icon: 'ti-receipt-2' },
        ].map((c) => (
          <div className="col-md-4" key={c.label}>
            <div className="card border mb-0"><div className="card-body d-flex align-items-center">
              <span className="avatar avatar-lg bg-primary-transparent text-primary me-3"><i className={`ti ${c.icon}`} style={{ fontSize: 22 }} /></span>
              <div><p className="mb-1 text-muted">{c.label}</p><h5 className="mb-0 fw-bold">{c.value}</h5></div>
            </div></div>
          </div>
        ))}
      </div>

      <div className="card">
        <div className="card-header d-flex align-items-center justify-content-between flex-wrap row-gap-3">
          <div className="search-set">
            <div className="search-input">
              <span className="btn btn-searchset"><i className="ti ti-search fs-14"></i></span>
              <input className="form-control" placeholder="IMEI, serial, product or supplier" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          </div>
          <div className="btn-group">
            {[['InStock', 'In stock'], ['Sold', 'Sold'], ['Returned', 'Returned'], ['Removed', 'Removed'], ['', 'All']].map(([v, label]) => (
              <button key={v} type="button" className={`btn btn-sm ${status === v ? 'btn-primary' : 'btn-outline-primary'}`} onClick={() => setStatus(v)}>{label}</button>
            ))}
          </div>
        </div>
        <div className="card-body p-0">
          {error && <div className="alert alert-danger m-3">{error}</div>}
          {notice && <div className="alert alert-success m-3 d-flex justify-content-between"><span>{notice}</span><button type="button" className="btn-close" onClick={() => setNotice(null)}></button></div>}
          <div className="table-responsive">
            <table className="table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>IMEI / Serial</th>
                  <th>Color</th>
                  <th>Condition</th>
                  <th>Battery</th>
                  <th>Status</th>
                  <th className="text-end">Cost</th>
                  <th className="text-end">Sale price</th>
                  <th>Received</th>
                  <th>Sale</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {loading && units.length === 0 && (
                  <tr><td colSpan={11} className="text-center py-4"><span className="spinner-border spinner-border-sm text-primary"></span></td></tr>
                )}
                {!loading && units.length === 0 && (
                  <tr><td colSpan={11} className="text-center text-muted py-4">No phones{status ? ` ${STATUS[status]?.label.toLowerCase()}` : ''}.</td></tr>
                )}
                {units.map((u) => (
                  <tr key={u.id} style={{ cursor: 'pointer' }} onClick={() => setSelected(u)}>
                    <td>
                      <div className="fw-semibold">{u.productName}</div>
                      <small className="text-muted">{[u.brand, u.model].filter(Boolean).join(' ')}</small>
                    </td>
                    <td>
                      {u.imei && <div>{u.imei}{u.imei2 && <span className="text-muted"> / {u.imei2}</span>}</div>}
                      {u.serialNumber && <small className="text-muted">S/N {u.serialNumber}</small>}
                    </td>
                    <td>{u.color || '-'}</td>
                    <td>{u.condition}{u.ptaStatus && <div><small className="text-muted">{u.ptaStatus}</small></div>}</td>
                    <td>{u.batteryHealthPercent != null ? `${u.batteryHealthPercent}%` : '-'}</td>
                    <td><span className={`badge ${STATUS[u.status]?.cls ?? 'bg-light text-dark'}`}>{STATUS[u.status]?.label ?? u.status}</span></td>
                    <td className="text-end">{money(u.purchaseCost)}</td>
                    <td className="text-end">{money(u.salePrice)}</td>
                    <td>
                      <div>{new Date(u.receivedAt).toLocaleDateString()}</div>
                      <small className="text-muted">{u.supplierName}{u.purchaseReference ? ` · ${u.purchaseReference}` : ''}</small>
                    </td>
                    <td>{u.saleReference ? <><div>{u.saleReference}</div><small className="text-muted">{u.soldAt ? new Date(u.soldAt).toLocaleDateString() : ''}</small></> : '-'}</td>
                    <td className="text-nowrap">
                      {u.status === 'InStock' && (
                        <button type="button" className="btn btn-sm btn-outline-danger" onClick={(e) => { e.stopPropagation(); setRemoving(u); }}>
                          <i className="ti ti-package-export me-1"></i>Remove from stock
                        </button>
                      )}
                      {u.status === 'Removed' && <small className="text-danger">{u.removedReason}</small>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {removing && (
        <RemoveFromStockModal
          unit={removing}
          onClose={() => setRemoving(null)}
          onRemoved={(u) => {
            setRemoving(null);
            setUnits((prev) => (status && status !== 'Removed' ? prev.filter((x) => x.id !== u.id) : prev.map((x) => (x.id === u.id ? u : x))));
            setNotice(`${u.productName}${u.imei ? ` (IMEI ${u.imei})` : ''} is out of stock. ${money(u.purchaseCost)} was recorded as a loss.`);
          }}
        />
      )}

      {selected && (
        <div className="modal fade show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }} tabIndex={-1} onClick={() => setSelected(null)}>
          <div className="modal-dialog modal-dialog-centered" onClick={(e) => e.stopPropagation()}>
            <div className="modal-content">
              <div className="modal-header">
                <h5 className="modal-title">{selected.productName}</h5>
                <button type="button" className="btn-close" onClick={() => setSelected(null)}></button>
              </div>
              <div className="modal-body">
                <table className="table table-sm mb-0">
                  <tbody>
                    {([
                      ['IMEI 1', selected.imei], ['IMEI 2', selected.imei2], ['Serial number', selected.serialNumber],
                      ['RAM / Storage', selected.ramGb || selected.storageGb ? `${selected.ramGb ?? '?'} GB / ${selected.storageGb ?? '?'} GB` : null],
                      ['Color', selected.color], ['Condition', selected.condition], ['PTA status', selected.ptaStatus], ['Warranty', selected.warranty ?? 'No warranty'], ['Status', STATUS[selected.status]?.label ?? selected.status],
                      ['OS', selected.osVersion], ['Build', selected.buildNumber], ['Security patch', selected.securityPatch],
                      ['Battery health', selected.batteryHealthPercent != null ? `${selected.batteryHealthPercent}%` : null],
                      ['Battery cycles', selected.batteryCycleCount != null ? String(selected.batteryCycleCount) : null],
                      ['Purchase cost', money(selected.purchaseCost)], ['Supplier', selected.supplierName],
                      ['Purchase', selected.purchaseReference], ['Received', `${new Date(selected.receivedAt).toLocaleString()}${selected.createdBy ? ` by ${selected.createdBy}` : ''}`],
                      ['Sale', selected.saleReference],
                      ['Removed from stock', selected.removedAt ? `${new Date(selected.removedAt).toLocaleString()}${selected.removedBy ? ` by ${selected.removedBy}` : ''}` : null],
                      ['Reason', selected.removedReason],
                      ['Loss recorded', selected.status === 'Removed' ? money(selected.purchaseCost) : null],
                      ['Notes', selected.notes],
                    ] as [string, string | null | undefined][]).filter(([, v]) => v).map(([k, v]) => (
                      <tr key={k}><th className="text-muted fw-normal" style={{ width: '40%' }}>{k}</th><td>{v}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default MobileUnits;
