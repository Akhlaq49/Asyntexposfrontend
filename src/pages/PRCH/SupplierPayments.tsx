import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import PageHeader from '../../components/common/PageHeader';
import AdminDeleteModal from '../../components/common/AdminDeleteModal';
import ExportButtons from '../../components/common/ExportButtons';
import { exportToExcel, exportToPDF } from '../../utils/exportUtils';
import { printReport } from '../../utils/printReport';
import { PAYMENT_METHODS, apiError } from '../../services/PRCH/purchasePaymentService';
import {
  SupplierBalance, SupplierAccount, getSupplierBalances, getSupplierAccount, payOnAccount, applySupplierAdvance, voidSupplierPayment,
} from '../../services/PRCH/supplierPaymentService';

const money = (n: number) => `Rs ${(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const showDate = (d?: string | null) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '-');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const r2 = (n: number) => Math.round(n * 100) / 100;
const daysSince = (d?: string | null) => (d ? Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / 86400000)) : 0);

interface PayForm { amount: string; method: string; date: string; paymentRef: string; notes: string; mode: 'auto' | 'choose'; shares: Record<number, string> }
const emptyPay = (): PayForm => ({ amount: '', method: 'Cash', date: today(), paymentRef: '', notes: '', mode: 'auto', shares: {} });

/**
 * Purchases > Supplier Payments: what is owed to each supplier, and paying a supplier on account -
 * one payment split over the unpaid bills (oldest first, or as chosen); what is left stays as an advance.
 */
const SupplierPayments: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const [rows, setRows] = useState<SupplierBalance[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [onlyOwed, setOnlyOwed] = useState(true);
  const [toast, setToast] = useState<{ type: 'success' | 'danger'; text: string } | null>(null);

  const [account, setAccount] = useState<SupplierAccount | null>(null);
  const [accountLoading, setAccountLoading] = useState(false);
  const [paying, setPaying] = useState(false);
  const [pay, setPay] = useState<PayForm>(emptyPay());
  const [payError, setPayError] = useState('');
  const [busy, setBusy] = useState(false);
  const [voidId, setVoidId] = useState<number | null>(null);

  const flash = (type: 'success' | 'danger', text: string) => { setToast({ type, text }); window.setTimeout(() => setToast(null), 5000); };

  const load = useCallback(async () => {
    setLoading(true);
    try { setRows(await getSupplierBalances()); } catch (e) { flash('danger', apiError(e, 'Could not load supplier balances')); }
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const openAccount = useCallback(async (supplier: string, thenPay = false) => {
    setAccountLoading(true); setPaying(false);
    try {
      const a = await getSupplierAccount(supplier);
      setAccount(a);
      if (thenPay) { setPay({ ...emptyPay(), amount: a.balance.due > 0 ? String(r2(a.balance.due)) : '' }); setPayError(''); setPaying(true); }
    } catch (e) { flash('danger', apiError(e, 'Could not load the supplier account')); }
    setAccountLoading(false);
  }, []);

  // ?supplier=Name opens that supplier's account (links from other pages)
  useEffect(() => {
    const s = params.get('supplier');
    if (s) { openAccount(s, params.get('pay') === '1'); setParams({}, { replace: true }); }
  }, [params, setParams, openAccount]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => (!onlyOwed || r.due > 0.004 || r.advance > 0.004) && (!q || r.supplierName.toLowerCase().includes(q) || (r.phone || '').includes(q)));
  }, [rows, search, onlyOwed]);
  const totals = useMemo(() => ({
    due: rows.reduce((s, r) => s + r.due, 0),
    advance: rows.reduce((s, r) => s + r.advance, 0),
    suppliers: rows.filter((r) => r.due > 0.004).length,
    bills: rows.reduce((s, r) => s + r.openBills, 0),
  }), [rows]);

  /* ── pay on account ── */
  const amount = Number(pay.amount) || 0;
  const plan = useMemo(() => {
    if (!account) return { lines: [] as { purchaseId: number; reference: string; due: number; share: number }[], used: 0 };
    let left = amount;
    const lines = account.openBills.map((b) => {
      const share = pay.mode === 'auto' ? Math.max(0, Math.min(b.due, left)) : Math.max(0, Number(pay.shares[b.purchaseId]) || 0);
      if (pay.mode === 'auto') left = r2(left - share);
      return { purchaseId: b.purchaseId, reference: b.reference, due: b.due, share: r2(share) };
    });
    return { lines, used: r2(lines.reduce((s, l) => s + l.share, 0)) };
  }, [account, amount, pay.mode, pay.shares]);
  const advanceLeft = r2(amount - plan.used);

  const submitPay = async () => {
    if (!account) return;
    if (amount <= 0) { setPayError('Enter an amount greater than 0.'); return; }
    if (pay.mode === 'choose') {
      const over = plan.lines.find((l) => l.share > l.due + 0.004);
      if (over) { setPayError(`${over.reference}: only ${money(over.due)} is due.`); return; }
      if (plan.used > amount + 0.004) { setPayError(`The amounts put on bills (${money(plan.used)}) are more than the payment (${money(amount)}).`); return; }
    }
    setBusy(true); setPayError('');
    try {
      const a = await payOnAccount({
        supplierId: account.balance.supplierId ?? null, supplierName: account.supplierName, amount: r2(amount), method: pay.method,
        date: pay.date, paymentRef: pay.paymentRef.trim() || undefined, notes: pay.notes.trim() || undefined,
        allocations: pay.mode === 'choose' ? plan.lines.filter((l) => l.share > 0).map((l) => ({ purchaseId: l.purchaseId, amount: l.share })) : undefined,
      });
      setAccount(a); setPaying(false);
      flash('success', `${a.payments[0]?.reference || 'Payment'}: ${money(amount)} paid to ${a.supplierName}${advanceLeft > 0.004 ? ` (${money(advanceLeft)} kept as advance)` : ''}.`);
      load();
    } catch (e) { setPayError(apiError(e)); }
    setBusy(false);
  };

  const applyAdvance = async () => {
    if (!account) return;
    setBusy(true);
    try { const a = await applySupplierAdvance(account.supplierName); setAccount(a); flash('success', `Advance used on ${a.supplierName}'s unpaid bills.`); load(); }
    catch (e) { flash('danger', apiError(e)); }
    setBusy(false);
  };

  const confirmVoid = async () => {
    if (voidId == null) return;
    try { const a = await voidSupplierPayment(voidId); setAccount(a); flash('success', 'Payment removed; the bills it paid are owed again.'); load(); }
    catch (e) { flash('danger', apiError(e)); }
    setVoidId(null);
  };

  const cols = ['Supplier', 'Phone', 'Billed', 'Paid', 'Due', 'Advance', 'Balance', 'Unpaid bills', 'Oldest unpaid'];
  const exportRows = filtered.map((r) => [r.supplierName, r.phone || '', r.billed.toFixed(2), r.paid.toFixed(2), r.due.toFixed(2), r.advance.toFixed(2), r.balance.toFixed(2), r.openBills, showDate(r.oldestDue)]);

  return (
    <>
      <PageHeader title="Supplier Payments" subtitle="What each supplier is owed - pay them on account" breadcrumbs={[{ title: 'Purchases' }]} />

      {toast && <div className={`alert alert-${toast.type} py-2`}>{toast.text}</div>}

      <div className="row g-3 mb-3">
        {[
          { label: 'Owed to suppliers', value: money(totals.due), icon: 'ti-cash', cls: 'danger' },
          { label: 'Unpaid bills', value: String(totals.bills), icon: 'ti-file-invoice', cls: 'warning' },
          { label: 'Suppliers to pay', value: String(totals.suppliers), icon: 'ti-users', cls: 'info' },
          { label: 'Advances with suppliers', value: money(totals.advance), icon: 'ti-wallet', cls: 'success' },
        ].map((c) => (
          <div className="col-sm-6 col-xl-3" key={c.label}>
            <div className="card mb-0"><div className="card-body d-flex align-items-center gap-3">
              <span className={`avatar avatar-md bg-${c.cls}-transparent text-${c.cls} rounded`}><i className={`ti ${c.icon} fs-20`} /></span>
              <div><small className="text-muted d-block">{c.label}</small><h5 className="mb-0">{c.value}</h5></div>
            </div></div>
          </div>
        ))}
      </div>

      <div className="card">
        <div className="card-header d-flex flex-wrap gap-2 align-items-center justify-content-between">
          <div className="d-flex gap-2 align-items-center">
            <input className="form-control form-control-sm" style={{ width: 220 }} placeholder="Search supplier or phone" value={search} onChange={(e) => setSearch(e.target.value)} />
            <div className="form-check mb-0">
              <input className="form-check-input" type="checkbox" id="only-owed" checked={onlyOwed} onChange={(e) => setOnlyOwed(e.target.checked)} />
              <label className="form-check-label" htmlFor="only-owed">Only with a balance</label>
            </div>
          </div>
          <ExportButtons onExportExcel={() => exportToExcel(cols, exportRows, 'supplier-balances')}
            onExportPDF={() => exportToPDF(cols, exportRows, 'supplier-balances', 'Supplier balances')}
            onPrint={() => printReport(cols, exportRows, 'supplier-balances', 'Supplier balances')} />
        </div>
        <div className="card-body p-0">
          <div className="table-responsive">
            <table className="table table-hover mb-0 align-middle">
              <thead className="thead-light">
                <tr><th>Supplier</th><th className="text-end">Billed</th><th className="text-end">Paid</th><th className="text-end">Due</th><th className="text-end">Advance</th><th className="text-end">Balance</th><th>Unpaid bills</th><th className="text-end">Actions</th></tr>
              </thead>
              <tbody>
                {loading ? <tr><td colSpan={8} className="text-center text-muted py-4">Loading...</td></tr>
                  : filtered.length === 0 ? <tr><td colSpan={8} className="text-center text-muted py-4">No supplier balances.</td></tr>
                  : filtered.map((r) => (
                    <tr key={r.supplierName}>
                      <td><div className="fw-semibold">{r.supplierName}</div>{r.phone && <small className="text-muted">{r.phone}</small>}</td>
                      <td className="text-end">{money(r.billed)}</td>
                      <td className="text-end">{money(r.paid)}</td>
                      <td className={`text-end ${r.due > 0.004 ? 'text-danger fw-semibold' : ''}`}>{money(r.due)}</td>
                      <td className="text-end text-success">{r.advance > 0.004 ? money(r.advance) : '-'}</td>
                      <td className="text-end fw-semibold">{r.balance < 0 ? <span className="text-success" title="The supplier holds an advance">{money(-r.balance)} CR</span> : money(r.balance)}</td>
                      <td>{r.openBills > 0 ? <>{r.openBills}<small className="text-muted d-block">oldest {showDate(r.oldestDue)} ({daysSince(r.oldestDue)} days)</small></> : '-'}</td>
                      <td className="text-end text-nowrap">
                        <button className="btn btn-sm btn-outline-secondary me-1" onClick={() => openAccount(r.supplierName)}>Account</button>
                        <button className="btn btn-sm btn-success" onClick={() => openAccount(r.supplierName, true)}><i className="ti ti-cash me-1" />Pay</button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* ───────────── supplier account ───────────── */}
      {(account || accountLoading) && (
        <div className="modal fade show d-block" tabIndex={-1} style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}>
          <div className="modal-dialog modal-xl modal-dialog-centered modal-dialog-scrollable">
            <div className="modal-content">
              <div className="modal-header">
                <h4 className="modal-title">{account ? `${account.supplierName} - account` : 'Loading...'}</h4>
                <button type="button" className="btn-close" disabled={busy} onClick={() => { setAccount(null); setPaying(false); }} />
              </div>
              {account && (
                <div className="modal-body">
                  <div className="row g-2 mb-3 text-center">
                    {[{ l: 'Billed', v: money(account.balance.billed) }, { l: 'Paid', v: money(account.balance.paid) },
                      { l: 'Due', v: money(account.balance.due), cls: account.balance.due > 0.004 ? 'text-danger' : '' },
                      { l: 'Advance', v: money(account.balance.advance), cls: 'text-success' }].map((c) => (
                      <div className="col-6 col-md-3" key={c.l}>
                        <div className="border rounded p-2"><small className="text-muted d-block">{c.l}</small><span className={`fw-semibold ${c.cls || ''}`}>{c.v}</span></div>
                      </div>
                    ))}
                  </div>

                  {!paying ? (
                    <div className="d-flex gap-2 mb-3">
                      <button className="btn btn-success" onClick={() => { setPay({ ...emptyPay(), amount: account.balance.due > 0 ? String(r2(account.balance.due)) : '' }); setPayError(''); setPaying(true); }}>
                        <i className="ti ti-cash me-1" />Pay on account
                      </button>
                      {account.payments.some((p) => p.unallocated > 0.004) && account.openBills.length > 0 && (
                        <button className="btn btn-outline-success" disabled={busy} onClick={applyAdvance} title="Use the money already paid ahead on the unpaid bills, oldest first">
                          Use advance on unpaid bills
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="border rounded p-3 mb-3 bg-light">
                      <h6 className="mb-3">Pay {account.supplierName}</h6>
                      <div className="row g-3">
                        <div className="col-md-3">
                          <label className="form-label mb-1">Amount (Rs)</label>
                          <input type="number" min={0} step="0.01" className="form-control" autoFocus value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} />
                        </div>
                        <div className="col-md-3">
                          <label className="form-label mb-1">Date</label>
                          <input type="date" className="form-control" value={pay.date} onChange={(e) => setPay({ ...pay, date: e.target.value })} />
                        </div>
                        <div className="col-md-3">
                          <label className="form-label mb-1">Method</label>
                          <select className="form-select" value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}>
                            {PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>)}
                          </select>
                        </div>
                        <div className="col-md-3">
                          <label className="form-label mb-1">Cheque / transfer no. <small className="text-muted">(optional)</small></label>
                          <input className="form-control" maxLength={60} value={pay.paymentRef} onChange={(e) => setPay({ ...pay, paymentRef: e.target.value })} />
                        </div>
                        <div className="col-12">
                          <label className="form-label mb-1">Notes <small className="text-muted">(optional)</small></label>
                          <input className="form-control" maxLength={500} value={pay.notes} onChange={(e) => setPay({ ...pay, notes: e.target.value })} />
                        </div>
                        <div className="col-12">
                          <div className="btn-group">
                            <button type="button" className={`btn btn-sm ${pay.mode === 'auto' ? 'btn-primary' : 'btn-outline-primary'}`} onClick={() => setPay({ ...pay, mode: 'auto' })}>Oldest bills first</button>
                            <button type="button" className={`btn btn-sm ${pay.mode === 'choose' ? 'btn-primary' : 'btn-outline-primary'}`} disabled={account.openBills.length === 0}
                              onClick={() => setPay({ ...pay, mode: 'choose', shares: Object.fromEntries(plan.lines.map((l) => [l.purchaseId, l.share ? String(l.share) : ''])) })}>Choose bills</button>
                          </div>
                        </div>
                      </div>
                      {account.openBills.length > 0 && (
                        <div className="table-responsive mt-3">
                          <table className="table table-sm mb-0 align-middle bg-white">
                            <thead className="thead-light"><tr><th>Bill</th><th>Date</th><th className="text-end">Total</th><th className="text-end">Due</th><th className="text-end" style={{ width: 170 }}>Pay now</th></tr></thead>
                            <tbody>
                              {account.openBills.map((b) => {
                                const line = plan.lines.find((l) => l.purchaseId === b.purchaseId);
                                return (
                                  <tr key={b.purchaseId}>
                                    <td>{b.reference}</td><td>{showDate(b.date)}</td><td className="text-end">{money(b.total)}</td><td className="text-end">{money(b.due)}</td>
                                    <td className="text-end">
                                      {pay.mode === 'auto' ? (line?.share ? money(line.share) : '-') : (
                                        <input type="number" min={0} step="0.01" className="form-control form-control-sm text-end" value={pay.shares[b.purchaseId] ?? ''}
                                          onChange={(e) => setPay({ ...pay, shares: { ...pay.shares, [b.purchaseId]: e.target.value } })} />
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                      <div className="mt-2 small">
                        On bills: <strong>{money(plan.used)}</strong>
                        {advanceLeft > 0.004 && <> &middot; kept as advance: <strong className="text-success">{money(advanceLeft)}</strong> (used on later bills)</>}
                        {advanceLeft < -0.004 && <> &middot; <span className="text-danger">{money(-advanceLeft)} more than the payment</span></>}
                      </div>
                      {payError && <div className="alert alert-danger py-2 mt-2 mb-0">{payError}</div>}
                      <div className="d-flex justify-content-end gap-2 mt-3">
                        <button className="btn btn-secondary" disabled={busy} onClick={() => setPaying(false)}>Cancel</button>
                        <button className="btn btn-success" disabled={busy} onClick={submitPay}>{busy ? 'Saving...' : 'Record payment'}</button>
                      </div>
                    </div>
                  )}

                  {!paying && (
                    <>
                      <h6 className="mb-2">Unpaid bills</h6>
                      {account.openBills.length === 0 ? <p className="text-muted small">Nothing owed on any bill.</p> : (
                        <div className="table-responsive mb-3">
                          <table className="table table-sm align-middle mb-0">
                            <thead className="thead-light"><tr><th>Bill</th><th>Date</th><th className="text-end">Total</th><th className="text-end">Paid</th><th className="text-end">Due</th><th>Status</th></tr></thead>
                            <tbody>
                              {account.openBills.map((b) => (
                                <tr key={b.purchaseId}>
                                  <td>{b.reference}</td><td>{showDate(b.date)} <small className="text-muted">({daysSince(b.date)} days)</small></td>
                                  <td className="text-end">{money(b.total)}</td><td className="text-end">{money(b.paid)}</td><td className="text-end text-danger">{money(b.due)}</td>
                                  <td><span className={`badge ${b.paymentStatus === 'Partial' ? 'bg-warning' : 'bg-danger'}`}>{b.paymentStatus}</span></td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </>
                  )}

                  <h6 className="mb-2">Payments on account</h6>
                  {account.payments.length === 0 ? <p className="text-muted small mb-0">None yet.</p> : (
                    <div className="table-responsive">
                      <table className="table table-sm align-middle mb-0">
                        <thead className="thead-light"><tr><th>Reference</th><th>Date</th><th>Method</th><th className="text-end">Amount</th><th>Used on</th><th className="text-end">Advance left</th><th /></tr></thead>
                        <tbody>
                          {account.payments.map((p) => (
                            <tr key={p.id}>
                              <td>{p.reference}{p.paymentRef && <small className="text-muted d-block">{p.paymentRef}</small>}</td>
                              <td>{showDate(p.date)}</td>
                              <td>{p.method}</td>
                              <td className="text-end">{money(p.amount)}</td>
                              <td><small>{p.allocations.length === 0 ? '-' : p.allocations.map((a) => `${a.reference}: ${money(a.amount)}`).join(', ')}</small>{p.notes && <small className="text-muted d-block">{p.notes}</small>}</td>
                              <td className="text-end text-success">{p.unallocated > 0.004 ? money(p.unallocated) : '-'}</td>
                              <td className="text-end"><button className="btn btn-sm btn-outline-danger" title="Remove a payment entered by mistake" onClick={() => setVoidId(p.id)}><i className="ti ti-trash" /></button></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <AdminDeleteModal show={voidId != null} onClose={() => setVoidId(null)} onConfirm={confirmVoid}
        title="Remove payment" message="Remove this payment on account? The bills it paid will be owed again." />
    </>
  );
};

export default SupplierPayments;
