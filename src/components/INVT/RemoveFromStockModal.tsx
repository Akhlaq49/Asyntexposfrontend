import React, { useEffect, useRef, useState } from 'react';
import { removeFromStock, type DeviceUnit } from '../../services/INVT/mobileStockService';
import { authService } from '../../services/SECU/authService';
import { apiError } from '../../services/PRCH/purchasePaymentService';

const money = (n: number) => `Rs ${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const REASONS = ['Damaged / not working', 'Lost or stolen', 'Wrong or test entry', 'Other'];

/**
 * Phones (IMEI) > Remove from stock: takes a phone in stock out of stock for good. The shop sees, before it confirms,
 * that the phone's purchase price is booked as a loss in its accounts. A reason and the admin password are needed.
 */
const RemoveFromStockModal: React.FC<{ unit: DeviceUnit; onClose: () => void; onRemoved: (u: DeviceUnit) => void }> = ({ unit, onClose, onRemoved }) => {
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const first = useRef<HTMLSelectElement>(null);
  useEffect(() => { first.current?.focus(); }, []);

  const text = [reason, details.trim()].filter(Boolean).join(': ');
  const phone = unit.imei ? `IMEI ${unit.imei}` : unit.serialNumber ? `S/N ${unit.serialNumber}` : '';

  const submit = async () => {
    if (!reason) { setError('Choose why the phone is taken out of stock.'); return; }
    if (reason === 'Other' && details.trim().length < 3) { setError('Write why the phone is taken out of stock.'); return; }
    if (!password.trim()) { setError('Enter the admin password.'); return; }
    setSaving(true); setError('');
    try {
      if (!(await authService.verifyAdminPassword(password))) { setError('The admin password is not right.'); return; }
      onRemoved(await removeFromStock(unit.id, text));
    } catch (e) {
      setError(apiError(e, 'The phone could not be taken out of stock.'));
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
              <div className="fw-semibold">{unit.productName}</div>
              <small className="text-muted">{[phone, unit.color, unit.condition].filter(Boolean).join(' · ')}</small>
            </div>

            {/* what this does to the books, before anything is done */}
            <div className="alert alert-danger mb-3" role="alert">
              <div className="fw-bold fs-6 mb-1"><i className="ti ti-alert-triangle me-1"></i>This phone's price will be recorded as a loss</div>
              The phone leaves stock for good and can no longer be sold. Its purchase price, <strong>{money(unit.purchaseCost)}</strong>,
              is entered in your accounts as a <strong>loss</strong> (Stock written off) and lowers your profit by that amount.
              Use it only for a phone that is damaged, lost or stolen, or entered by mistake. A phone going back to the supplier
              is a Purchase Return instead.
            </div>

            <div className="mb-3">
              <label className="form-label">Reason <span className="text-danger">*</span></label>
              <select ref={first} className="form-select" value={reason} onChange={(e) => { setReason(e.target.value); setError(''); }}>
                <option value="">Choose...</option>
                {REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
            <div className="mb-3">
              <label className="form-label">Details {reason === 'Other' && <span className="text-danger">*</span>}</label>
              <input className="form-control" maxLength={250} value={details} placeholder="e.g. screen broken in the shop" onChange={(e) => { setDetails(e.target.value); setError(''); }} />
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
              Remove and record {money(unit.purchaseCost)} as loss
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default RemoveFromStockModal;
