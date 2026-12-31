import React, { useState } from 'react';
import { createCustomer, type Customer } from '../../services/PRTY/customerService';
import { showError } from '../../utils/alertUtils';

interface Props {
  show: boolean;
  onClose: () => void;
  /** The new customer, to add to the list and select */
  onCreated: (customer: Customer) => void;
}

const empty = { name: '', phone: '', cnic: '', email: '', address: '', city: '' };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Adds a customer while making a sale, in a popup, without leaving the POS screen */
const QuickAddCustomerModal: React.FC<Props> = ({ show, onClose, onCreated }) => {
  const [form, setForm] = useState(empty);
  const [saving, setSaving] = useState(false);

  if (!show) return null;

  const close = () => {
    setForm(empty);
    onClose();
  };

  const save = async () => {
    const email = form.email.replace(/[\u200B-\u200D\uFEFF\u00A0]/g, '').trim();
    if (!form.name.trim()) {
      showError('Type the customer name.');
      return;
    }
    if (email && !EMAIL_RE.test(email)) {
      showError('The email is not valid. Correct it or leave it empty.');
      return;
    }
    setSaving(true);
    try {
      const created = await createCustomer({
        name: form.name.trim(), phone: form.phone.trim(), cnic: form.cnic.trim(), email,
        address: form.address.trim(), city: form.city.trim(), status: 'active',
      });
      setForm(empty);
      onCreated(created);
    } catch {
      showError('The customer could not be saved. Try again.');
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
            <h4 className="modal-title">Add Customer</h4>
            <button type="button" className="close" onClick={close} aria-label="Close"><span>&times;</span></button>
          </div>
          <div className="modal-body">
            {field('name', 'Customer name *', 'text', true)}
            <div className="row">
              <div className="col-md-6">{field('phone', 'Phone')}</div>
              <div className="col-md-6">{field('cnic', 'CNIC')}</div>
            </div>
            <div className="row">
              <div className="col-md-6">{field('city', 'City')}</div>
              <div className="col-md-6">{field('email', 'Email', 'email')}</div>
            </div>
            {field('address', 'Address')}
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary me-2" onClick={close} disabled={saving}>Cancel</button>
            <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>
              {saving ? <><span className="spinner-border spinner-border-sm me-1"></span>Saving...</> : 'Save customer'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default QuickAddCustomerModal;
