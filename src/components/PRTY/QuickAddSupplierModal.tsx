import React, { useState } from 'react';
import { createParty, type Party } from '../../services/PRTY/partyService';
import { showError } from '../../utils/alertUtils';

interface Props {
  show: boolean;
  onClose: () => void;
  /** The new supplier, to add to the list and select */
  onCreated: (supplier: Party) => void;
}

const empty = { fullName: '', phone: '', email: '', address: '', city: '' };

/** Adds a supplier from where it is needed (stock in), in a popup, without leaving the page */
const QuickAddSupplierModal: React.FC<Props> = ({ show, onClose, onCreated }) => {
  const [form, setForm] = useState(empty);
  const [saving, setSaving] = useState(false);

  if (!show) return null;

  const close = () => {
    setForm(empty);
    onClose();
  };

  const save = async () => {
    if (!form.fullName.trim() && !form.phone.trim()) {
      showError('Type the supplier name or phone number.');
      return;
    }
    setSaving(true);
    try {
      const created = await createParty({
        fullName: form.fullName.trim(), lastName: '', email: form.email.trim(), phone: form.phone.trim(),
        address: form.address.trim(), city: form.city.trim(), state: '', country: '', postalCode: '', code: '',
        role: 'Supplier', status: 'active', isActive: true,
      });
      if (!created) throw new Error('not saved');
      setForm(empty);
      onCreated(created);
    } catch {
      showError('The supplier could not be saved. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const field = (key: keyof typeof empty, label: string, type = 'text', autoFocus = false) => (
    <div className="mb-3">
      <label className="form-label">{label}</label>
      <input
        type={type} className="form-control" value={form[key]} autoFocus={autoFocus}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        onKeyDown={(e) => { if (e.key === 'Enter') save(); }}
      />
    </div>
  );

  return (
    <div className="modal fade show d-block" tabIndex={-1} style={{ backgroundColor: 'rgba(0,0,0,0.5)' }} role="dialog" aria-modal="true">
      <div className="modal-dialog modal-dialog-centered">
        <div className="modal-content">
          <div className="modal-header">
            <h4 className="modal-title">Add Supplier</h4>
            <button type="button" className="close" onClick={close} aria-label="Close"><span>&times;</span></button>
          </div>
          <div className="modal-body">
            {field('fullName', 'Supplier name', 'text', true)}
            <div className="row">
              <div className="col-md-6">{field('phone', 'Phone')}</div>
              <div className="col-md-6">{field('city', 'City')}</div>
            </div>
            {field('address', 'Address')}
            {field('email', 'Email', 'email')}
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary me-2" onClick={close} disabled={saving}>Cancel</button>
            <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>
              {saving ? <><span className="spinner-border spinner-border-sm me-1"></span>Saving...</> : 'Save supplier'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default QuickAddSupplierModal;
