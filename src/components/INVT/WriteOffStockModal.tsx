import React, { useEffect, useRef, useState } from 'react';
import { writeOffStock, type StockWriteOff } from '../../services/INVT/accessoryStockService';
import type { ProductResponse } from '../../services/INVT/productService';
import { authService } from '../../services/SECU/authService';
import { apiError } from '../../services/PRCH/purchasePaymentService';

const money = (n: number) => `Rs ${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const REASONS = ['Damaged / not working', 'Lost or stolen', 'Expired', 'Wrong or test entry', 'Other'];

/**
 * Products > Remove from stock, for items without an IMEI (accessories): takes some of them out of stock for good.
 * Before it confirms, the shop sees that their purchase cost is booked as a loss. A reason and the admin password are
 * needed. (A phone is removed one by one on the Phones (IMEI) tab.)
 */
const WriteOffStockModal: React.FC<{ product: ProductResponse; onClose: () => void; onRemoved: (w: StockWriteOff) => void }> = ({ product, onClose, onRemoved }) => {
  const inStock = product.quantity ?? 0;
  const [quantity, setQuantity] = useState('1');
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => { first.current?.select(); }, []);

  const qty = Math.floor(Number(quantity) || 0);
  // the loss shown before saving: at the purchase price (the ledger uses the average cost of what is in stock)
  const unitCost = product.purchasePrice ?? 0;
  const estimate = qty > 0 ? qty * unitCost : 0;
  const text = [reason, details.trim()].filter(Boolean).join(': ');

  const submit = async () => {
    if (qty < 1) { setError('Enter how many to take out of stock (at least 1).'); return; }
    if (qty > inStock) { setError(`Only ${inStock} in stock.`); return; }
    if (!reason) { setError('Choose why the items are taken out of stock.'); return; }
    if (reason === 'Other' && details.trim().length < 3) { setError('Write why the items are taken out of stock.'); return; }
    if (!password.trim()) { setError('Enter the admin password.'); return; }
    setSaving(true); setError('');
    try {
      if (!(await authService.verifyAdminPassword(password))) { setError('The admin password is not right.'); return; }
      onRemoved(await writeOffStock(Number(product.id), qty, text));
    } catch (e) {
      setError(apiError(e, 'The items could not be taken out of stock.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal fade show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }} tabIndex={-1} onClick={onClose}>
      <div className="modal-dialog modal-dialog-centered" onClick={(e) => e.stopPropagation()}>
        <div className="modal-content">
          <div className="modal-header">
            <h5 className="modal-title"><i className="ti ti-package-export text-danger me-1"></i>Remove from stock</h5>
            <button type="button" className="btn-close" onClick={onClose}></button>
          </div>
          <div className="modal-body">
            <div className="mb-3">
              <div className="fw-semibold">{product.productName}</div>
              <small className="text-muted">{inStock} in stock{unitCost > 0 ? ` · purchase price ${money(unitCost)} each` : ''}</small>
            </div>

            {/* what this does to the books, before anything is done */}
            <div className="alert alert-danger mb-3" role="alert">
              <div className="fw-bold fs-6 mb-1"><i className="ti ti-alert-triangle me-1"></i>The price of these items will be recorded as a loss</div>
              They leave stock for good and can no longer be sold. Their purchase cost, about <strong>{money(estimate)}</strong>,
              is entered in your accounts as a <strong>loss</strong> (Stock written off) and lowers your profit by that amount.
              Use it only for items that are damaged, lost or stolen, expired, or entered by mistake. Items going back to the
              supplier are a Purchase Return instead.
            </div>

            <div className="row g-3 mb-3">
              <div className="col-4">
                <label className="form-label">Quantity <span className="text-danger">*</span></label>
                <input ref={first} type="number" min={1} max={inStock} step={1} className="form-control" value={quantity} onChange={(e) => { setQuantity(e.target.value); setError(''); }} />
              </div>
              <div className="col-8">
                <label className="form-label">Reason <span className="text-danger">*</span></label>
                <select className="form-select" value={reason} onChange={(e) => { setReason(e.target.value); setError(''); }}>
                  <option value="">Choose...</option>
                  {REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>
            </div>
            <div className="mb-3">
              <label className="form-label">Details {reason === 'Other' && <span className="text-danger">*</span>}</label>
              <input className="form-control" maxLength={250} value={details} placeholder="e.g. broken in the shop" onChange={(e) => { setDetails(e.target.value); setError(''); }} />
            </div>
            <div className="mb-1">
              <label className="form-label"><i className="ti ti-lock me-1"></i>Admin password <span className="text-danger">*</span></label>
              <input type="password" className="form-control" autoComplete="off" value={password}
                onChange={(e) => { setPassword(e.target.value); setError(''); }} onKeyDown={(e) => { if (e.key === 'Enter' && !saving) void submit(); }} />
            </div>
            {error && <div className="alert alert-warning py-2 mt-3 mb-0">{error}</div>}
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>Cancel</button>
            <button type="button" className="btn btn-danger" onClick={() => void submit()} disabled={saving}>
              {saving ? <span className="spinner-border spinner-border-sm me-1"></span> : <i className="ti ti-package-export me-1"></i>}
              Remove {qty > 0 ? qty : ''} and record as loss
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default WriteOffStockModal;
