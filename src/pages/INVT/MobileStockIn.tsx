import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import ConnectedPhonePanel from '../../components/INVT/ConnectedPhonePanel';
import { getParties, type Party } from '../../services/PRTY/partyService';
import QuickAddSupplierModal from '../../components/PRTY/QuickAddSupplierModal';
import ProfitLine from '../../components/INVT/ProfitLine';
import { profitOf } from '../../utils/profit';
import { PAYMENT_METHODS, apiError } from '../../services/PRCH/purchasePaymentService';
import {
  CONDITIONS,
  lookupDeviceUnit,
  matchMobileProduct,
  receiveMobileStock,
  type MobileProductMatch,
  type MobileStockReceipt,
} from '../../services/INVT/mobileStockService';
import { isIphoneSpecs, type MobileReading, type MobileSpecs } from '../../services/INVT/usbDeviceService';
import { showError } from '../../utils/alertUtils';
import { iphoneColors } from '../../utils/iphoneColors';
import { getWarranties, type DropdownOption } from '../../services/INVT/productService';

/** One phone on the list, before it is saved */
interface Line {
  key: string;
  usbDeviceId?: string;
  specs: MobileSpecs;
  serialNumber: string;
  imei: string;
  imei2: string;
  color: string;
  condition: string;
  purchasePrice: string;
  salePrice: string;
  osVersion: string;
  buildNumber: string;
  securityPatch: string;
  /** for an iPhone: PTA, Non-PTA or JV */
  ptaStatus: string;
  /** the name of the warranty given with it (Warranties page); '' = none */
  warranty: string;
  batteryHealthPercent: number | null;
  batteryCycleCount: number | null;
  batteryLevelPercent: number | null;
  missing: string[];
  match: MobileProductMatch | null;
  /** "Sold before" etc. */
  note: string | null;
  specsJson?: string;
  open: boolean;
}

const emptySpecs = (): MobileSpecs => ({
  productName: '', brand: '', manufacturer: '', model: '', ramGb: null, storageGb: null, chipset: '', cpuCores: null,
  operatingSystem: '', displaySize: '', displayResolution: '', refreshRateHz: null, rearCamera: '', frontCamera: '',
  batteryCapacityMah: null, network: '',
});

const money = (n: number) => `Rs ${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num = (s: string) => (s.trim() === '' ? 0 : Number(s) || 0);
const intOrNull = (s: string) => (s.trim() === '' ? null : Math.max(0, Math.floor(Number(s) || 0)) || null);
const today = () => new Date().toISOString().split('T')[0];

/** notIphone: an iPhone does not share it over USB, so the field is left out for an iPhone instead of typed by hand */
/** An iPhone's PTA status: registered with the PTA, not registered, or JV */
const PTA_STATUSES = ['PTA', 'Non-PTA', 'JV'];

/** The iPhones offered in the Model field of an iPhone added by hand (newest first; another one can still be typed) */
const IPHONE_MODELS = [
  'iPhone 18 Pro Max', 'iPhone 18 Pro', 'iPhone 17e', 'iPhone 17 Pro Max', 'iPhone 17 Pro', 'iPhone Air', 'iPhone 17', 'iPhone 16e',
  'iPhone 16 Pro Max', 'iPhone 16 Pro', 'iPhone 16 Plus', 'iPhone 16', 'iPhone 15 Pro Max', 'iPhone 15 Pro', 'iPhone 15 Plus', 'iPhone 15',
  'iPhone 14 Pro Max', 'iPhone 14 Pro', 'iPhone 14 Plus', 'iPhone 14', 'iPhone SE (3rd generation)', 'iPhone 13 Pro Max', 'iPhone 13 Pro',
  'iPhone 13', 'iPhone 13 mini', 'iPhone 12 Pro Max', 'iPhone 12 Pro', 'iPhone 12', 'iPhone 12 mini', 'iPhone SE (2nd generation)',
  'iPhone 11 Pro Max', 'iPhone 11 Pro', 'iPhone 11', 'iPhone XR', 'iPhone XS Max', 'iPhone XS', 'iPhone X',
];

const SPEC_FIELDS: { key: keyof MobileSpecs; label: string; type?: 'number'; notIphone?: boolean }[] = [
  { key: 'chipset', label: 'Chipset' },
  { key: 'cpuCores', label: 'CPU cores', type: 'number', notIphone: true },
  { key: 'operatingSystem', label: 'Operating system' },
  { key: 'displaySize', label: 'Display size', notIphone: true },
  { key: 'displayResolution', label: 'Resolution', notIphone: true },
  { key: 'refreshRateHz', label: 'Refresh rate (Hz)', type: 'number', notIphone: true },
  { key: 'rearCamera', label: 'Rear camera', notIphone: true },
  { key: 'frontCamera', label: 'Front camera', notIphone: true },
  // battery size (mAh) is still read and kept with the specs, but not asked here: only health (%) and cycles matter
  { key: 'network', label: 'Network', notIphone: true },
];

const MobileStockIn: React.FC = () => {
  const [suppliers, setSuppliers] = useState<Party[]>([]);
  /** popup to add a supplier without leaving this page */
  const [showAddSupplier, setShowAddSupplier] = useState(false);
  const [supplierId, setSupplierId] = useState<string>('');
  const [supplierRef, setSupplierRef] = useState('');
  const [date, setDate] = useState(today());
  const [notes, setNotes] = useState('');
  const [paid, setPaid] = useState('');
  const [method, setMethod] = useState('Cash');
  const [lines, setLines] = useState<Line[]>([]);
  const [saving, setSaving] = useState(false);
  const [receipt, setReceipt] = useState<MobileStockReceipt | null>(null);

  /** the shop's warranties (Warranties page), offered for each phone */
  const [warranties, setWarranties] = useState<DropdownOption[]>([]);

  useEffect(() => {
    getParties('Supplier').then(setSuppliers).catch(() => setSuppliers([]));
    getWarranties().then(setWarranties).catch(() => setWarranties([]));
  }, []);

  const update = (key: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const updateSpecs = (key: string, patch: Partial<MobileSpecs>) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, specs: { ...l.specs, ...patch } } : l)));

  /** The product this phone goes to: existing (same brand + model + RAM + storage) or new */
  const rematch = async (line: Line) => {
    try {
      const m = await matchMobileProduct(line.specs.brand, line.specs.model, line.specs.ramGb, line.specs.storageGb);
      setLines((ls) => ls.map((l) => {
        if (l.key !== line.key) return l;
        return {
          ...l,
          match: m,
          // prices start from the product's current ones
          salePrice: l.salePrice || (m && m.price > 0 ? String(m.price) : ''),
          purchasePrice: l.purchasePrice || (m && m.purchasePrice > 0 ? String(m.purchasePrice) : ''),
        };
      }));
    } catch {
      /* matching is a hint only */
    }
  };

  const addLine = async (line: Line) => {
    // the same phone twice, or one still in stock, can't be received
    const ids = [line.serialNumber, line.imei].filter(Boolean).map((x) => x.toUpperCase());
    if (ids.length && lines.some((l) => [l.serialNumber, l.imei, l.imei2].filter(Boolean).some((x) => ids.includes(x.toUpperCase())))) {
      showError('This phone is already on the list.');
      return;
    }
    let note: string | null = null;
    if (ids.length) {
      try {
        const existing = await lookupDeviceUnit(line.serialNumber, line.imei);
        if (existing?.status === 'InStock') {
          showError(`This phone is already in stock as ${existing.productName} (received ${new Date(existing.receivedAt).toLocaleDateString()}).`);
          return;
        }
        if (existing) note = `Was ${existing.status === 'Sold' ? `sold${existing.saleReference ? ` (${existing.saleReference})` : ''}`
          : existing.status === 'Removed' ? `removed from stock${existing.removedReason ? ` (${existing.removedReason})` : ''}` : 'returned to the supplier'} before - received again.`;
      } catch {
        /* the save checks again */
      }
    }
    const added = note ? { ...line, note: line.note ? `${note} ${line.note}` : note } : line;
    setLines((ls) => [added, ...ls]);
    rematch(added);
    setReceipt(null);
  };

  const onRead = (r: MobileReading) => {
    if (lines.some((l) => l.usbDeviceId === r.deviceId)) {
      showError('This phone is already on the list. Unplug it and connect the next one.');
      return;
    }
    addLine({
      key: `${r.deviceId}-${Date.now()}`,
      usbDeviceId: r.deviceId,
      specs: r.specs,
      serialNumber: r.serialNumber,
      imei: r.imei,
      imei2: r.imei2 || '',
      color: '',
      condition: 'New',
      purchasePrice: '',
      salePrice: '',
      osVersion: r.osVersion,
      buildNumber: r.buildNumber,
      securityPatch: r.securityPatch,
      ptaStatus: '',
      warranty: '',
      batteryHealthPercent: r.batteryHealthPercent == null ? null : Math.round(r.batteryHealthPercent),
      batteryCycleCount: r.batteryCycleCount,
      batteryLevelPercent: r.batteryLevelPercent,
      missing: r.missing,
      match: null,
      note: r.isAuthorized ? null : 'Only part of the details could be read (the phone did not allow USB access).',
      specsJson: JSON.stringify(r.raw),
      open: true, // shown open so the user checks what was read before saving
    });
  };

  /** A phone typed in by hand: an iPhone starts as Apple (so its form asks PTA status and colour, not RAM) */
  const addManual = (kind: 'android' | 'iphone') =>
    addLine({
      key: `manual-${Date.now()}`,
      specs: kind === 'iphone' ? { ...emptySpecs(), brand: 'Apple', manufacturer: 'Apple', operatingSystem: 'iOS' } : emptySpecs(),
      serialNumber: '', imei: '', imei2: '', color: '', condition: 'New',
      purchasePrice: '', salePrice: '', osVersion: '', buildNumber: '', securityPatch: '', ptaStatus: '', warranty: '', batteryHealthPercent: null,
      batteryCycleCount: null, batteryLevelPercent: null, missing: [], match: null, note: kind === 'iphone' ? 'iPhone typed in (not read from the phone).' : 'Android phone typed in (not read from the phone).', open: true,
    });

  const total = useMemo(() => lines.reduce((s, l) => s + num(l.purchasePrice), 0), [lines]);
  // the profit on the phones that have both prices
  const profit = useMemo(() => lines.reduce((s, l) => s + (profitOf(l.purchasePrice, l.salePrice)?.total ?? 0), 0), [lines]);
  const supplier = suppliers.find((s) => String(s.id) === supplierId);

  const problems = useMemo(() => {
    const p: string[] = [];
    if (!supplier) p.push('Choose the supplier.');
    if (lines.length === 0) p.push('Connect a phone and read it (or add one by hand).');
    lines.forEach((l, i) => {
      const n = `Phone ${lines.length - i}`;
      if (!l.serialNumber.trim() && !l.imei.trim()) p.push(`${n}: enter the serial number or IMEI.`);
      if (l.imei.trim() && !/^\d{14,16}$/.test(l.imei.replace(/[\s-]/g, ''))) p.push(`${n}: an IMEI is 15 digits.`);
      if (!l.match && !l.specs.model.trim()) p.push(`${n}: enter the model.`);
      if (num(l.purchasePrice) <= 0) p.push(`${n}: enter the purchase price.`);
      if (isIphoneSpecs(l.specs) && !l.ptaStatus) p.push(`${n}: choose whether the iPhone is PTA, Non-PTA or JV.`);
      if (isIphoneSpecs(l.specs) && !l.color.trim()) p.push(`${n}: choose the colour of the iPhone (its photo on the POS and website is picked by colour).`);
    });
    return p;
  }, [lines, supplier]);

  const save = async () => {
    if (problems.length) {
      showError(problems.join('\n'));
      return;
    }
    setSaving(true);
    try {
      const result = await receiveMobileStock({
        supplierId: supplier!.id,
        supplierName: supplier!.fullName,
        supplierRef: supplierRef || undefined,
        date: date ? new Date(`${date}T12:00:00`).toISOString() : undefined,
        paid: Math.max(0, num(paid)),
        paymentMethod: method,
        notes: notes || undefined,
        units: [...lines].reverse().map((l) => ({
          productId: l.match?.productId ?? null,
          specs: { ...l.specs, ramGb: isIphoneSpecs(l.specs) ? null : l.specs.ramGb },
          serialNumber: l.serialNumber.trim() || undefined,
          imei: l.imei.trim() || undefined,
          imei2: l.imei2.trim() || undefined,
          color: l.color.trim() || undefined,
          condition: l.condition,
          purchasePrice: num(l.purchasePrice),
          salePrice: l.salePrice.trim() ? num(l.salePrice) : null,
          batteryHealthPercent: l.batteryHealthPercent,
          batteryCycleCount: l.batteryCycleCount,
          osVersion: l.osVersion || undefined,
          buildNumber: l.buildNumber || undefined,
          securityPatch: l.securityPatch || undefined,
          ptaStatus: isIphoneSpecs(l.specs) ? l.ptaStatus || undefined : undefined,
          warranty: l.warranty || undefined,
          usbDeviceId: l.usbDeviceId,
          specsJson: l.specsJson,
        })),
      });
      setReceipt(result);
      setLines([]);
      setPaid('');
      setNotes('');
      setSupplierRef('');
    } catch (err) {
      showError(apiError(err, 'The phones could not be received.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="page-header">
        <div className="add-item d-flex">
          <div className="page-title">
            <h4 className="fw-bold">Mobile Stock In</h4>
            <h6>Connect each new phone with a USB cable: its details are read from the phone and it is added to stock</h6>
          </div>
        </div>
        <div className="page-btn d-flex gap-2">
          <Link to="/product-list?tab=phones" className="btn btn-outline-primary"><i className="ti ti-device-mobile me-1"></i>Phones in stock</Link>
          <Link to="/purchase-list" className="btn btn-secondary"><i className="ti ti-shopping-bag me-1"></i>Purchases</Link>
        </div>
      </div>

      {receipt && (
        <div className="alert alert-success d-flex justify-content-between align-items-center flex-wrap">
          <div>
            <strong>{receipt.units.length} phone(s) received</strong> from {receipt.supplierName} - purchase {receipt.reference}, total {money(receipt.total)}
            {receipt.paid > 0 ? `, paid ${money(receipt.paid)}` : ''} ({receipt.paymentStatus}).
            {receipt.productsCreated.length > 0 && <div className="small">New products: {receipt.productsCreated.join(', ')}</div>}
          </div>
          <div className="d-flex gap-2">
            <Link to="/product-list?tab=phones" className="btn btn-sm btn-success">View phones</Link>
            <button type="button" className="btn btn-sm btn-outline-success" onClick={() => setReceipt(null)}>Receive more</button>
          </div>
        </div>
      )}

      <div className="row">
        <div className="col-xl-4">
          <ConnectedPhonePanel onRead={onRead} readIds={lines.map((l) => l.usbDeviceId || '')} actionLabel="Add to stock list" />
          <div className="small text-muted mb-1"><i className="ti ti-keyboard me-1"></i>Phone can't be connected? Add it by hand:</div>
          <div className="d-flex gap-2 mb-3">
            <button type="button" className="btn btn-outline-secondary flex-fill" onClick={() => addManual('android')}>
              <i className="ti ti-brand-android me-1"></i>Android phone
            </button>
            <button type="button" className="btn btn-outline-secondary flex-fill" onClick={() => addManual('iphone')}>
              <i className="ti ti-brand-apple me-1"></i>iPhone
            </button>
          </div>

          <div className="card border">
            <div className="card-header"><h5 className="card-title mb-0">Supplier</h5></div>
            <div className="card-body">
              <div className="mb-3">
                <label className="form-label">Supplier <span className="text-danger">*</span></label>
                <div className="input-group">
                  <select className="form-select" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                    <option value="">Select</option>
                    {suppliers.map((s) => <option key={s.id} value={s.id}>{s.fullName || s.phone || 'Unnamed supplier'}</option>)}
                  </select>
                  <button type="button" className="btn btn-outline-primary text-nowrap" onClick={() => setShowAddSupplier(true)}>
                    Add New Supplier
                  </button>
                </div>
                {suppliers.length === 0 && <small className="text-muted">No suppliers yet: press Add New Supplier.</small>}
                <QuickAddSupplierModal
                  show={showAddSupplier}
                  onClose={() => setShowAddSupplier(false)}
                  onCreated={(s) => {
                    setSuppliers((list) => [s, ...list.filter((x) => x.id !== s.id)]);
                    setSupplierId(String(s.id));
                    setShowAddSupplier(false);
                  }}
                />
              </div>
              <div className="row">
                <div className="col-6 mb-3">
                  <label className="form-label">Supplier bill no.</label>
                  <input className="form-control" value={supplierRef} maxLength={50} onChange={(e) => setSupplierRef(e.target.value)} />
                </div>
                <div className="col-6 mb-3">
                  <label className="form-label">Date</label>
                  <input type="date" className="form-control" value={date} max={today()} onChange={(e) => setDate(e.target.value)} />
                </div>
              </div>
              <div className="mb-0">
                <label className="form-label">Notes</label>
                <textarea className="form-control" rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>
            </div>
          </div>
        </div>

        <div className="col-xl-8">
          <div className="card border">
            <div className="card-header d-flex justify-content-between align-items-center">
              <h5 className="card-title mb-0">Phones to receive <span className="badge bg-primary ms-1">{lines.length}</span></h5>
              <span className="fw-semibold">Total {money(total)}</span>
              {lines.length > 1 && lines.some((l) => profitOf(l.purchasePrice, l.salePrice)) && (
                <span className={`badge fs-6 ms-2 ${profit >= 0 ? 'bg-success' : 'bg-danger'}`}>{profit >= 0 ? 'Profit' : 'Loss'} {money(Math.abs(profit))}</span>
              )}
            </div>
            <div className="card-body">
              {lines.length === 0 && (
                <div className="text-center text-muted py-5">
                  <i className="ti ti-device-mobile-plus fs-1 d-block mb-2"></i>
                  Plug in a phone and click <strong>Add to stock list</strong>. Repeat for every phone in the delivery, then save.
                </div>
              )}

              {lines.map((l, i) => (
                <div key={l.key} className="border rounded p-3 mb-3">
                  <div className="d-flex justify-content-between align-items-start flex-wrap gap-2 mb-2">
                    <div>
                      <h6 className="mb-1">
                        <span className="text-muted me-1">#{lines.length - i}</span>
                        {l.match ? l.match.productName : l.specs.productName || 'New phone'}
                      </h6>
                      {l.match ? (
                        <span className="badge bg-info-transparent text-info">Adds to existing product · {l.match.unitsInStock} in stock</span>
                      ) : (
                        <span className="badge bg-warning-transparent text-warning">New product will be created</span>
                      )}
                      {l.note && <div className="small text-muted mt-1"><i className="ti ti-info-circle me-1"></i>{l.note}</div>}
                      {l.missing.length > 0 && <div className="small text-warning-emphasis mt-1">Not readable from the phone, please type: {l.missing.join(', ')}</div>}
                    </div>
                    <div className="d-flex gap-2">
                      <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => update(l.key, { open: !l.open })}>
                        {l.open ? 'Hide specs' : 'Specs'}
                      </button>
                      <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} title="Remove">
                        <i className="ti ti-trash"></i>
                      </button>
                    </div>
                  </div>

                  {/* 1. read from the phone (typed only when it could not be read) */}
                  <div className="small fw-semibold text-muted text-uppercase mb-1">From the phone</div>
                  <div className="row g-2">
                    <div className="col-md-4">
                      <label className="form-label small mb-0">Serial number</label>
                      <input className="form-control form-control-sm" value={l.serialNumber} maxLength={100} onChange={(e) => update(l.key, { serialNumber: e.target.value })} />
                    </div>
                    <div className="col-md-4">
                      <label className="form-label small mb-0">IMEI 1</label>
                      <input className="form-control form-control-sm" value={l.imei} inputMode="numeric" maxLength={17} placeholder="15 digits (*#06#)" onChange={(e) => update(l.key, { imei: e.target.value })} />
                    </div>
                    <div className="col-md-4">
                      <label className="form-label small mb-0">IMEI 2</label>
                      <input className="form-control form-control-sm" value={l.imei2} inputMode="numeric" maxLength={17} onChange={(e) => update(l.key, { imei2: e.target.value })} />
                    </div>
                    <div className="col-md-3">
                      <label className="form-label small mb-0">Brand</label>
                      <input className="form-control form-control-sm" value={l.specs.brand} onChange={(e) => updateSpecs(l.key, { brand: e.target.value })} onBlur={() => rematch(l)} />
                    </div>
                    <div className="col-md-3">
                      <label className="form-label small mb-0">Model</label>
                      <input className="form-control form-control-sm" value={l.specs.model} list={isIphoneSpecs(l.specs) ? 'iphone-models' : undefined}
                        placeholder={isIphoneSpecs(l.specs) ? 'Choose or type, e.g. iPhone 14' : ''}
                        onChange={(e) => updateSpecs(l.key, { model: e.target.value })} onBlur={() => rematch(l)} />
                    </div>
                    {/* an iPhone does not share its RAM: it is not asked */}
                    {!isIphoneSpecs(l.specs) && (
                      <div className="col-md-2">
                        <label className="form-label small mb-0">RAM (GB)</label>
                        <input type="number" min={0} className="form-control form-control-sm" value={l.specs.ramGb ?? ''} onChange={(e) => updateSpecs(l.key, { ramGb: intOrNull(e.target.value) })} onBlur={() => rematch(l)} />
                      </div>
                    )}
                    <div className="col-md-2">
                      <label className="form-label small mb-0">Storage (GB)</label>
                      <input type="number" min={0} className="form-control form-control-sm" value={l.specs.storageGb ?? ''} onChange={(e) => updateSpecs(l.key, { storageGb: intOrNull(e.target.value) })} onBlur={() => rematch(l)} />
                    </div>
                    {!l.match && (
                      <div className="col-md-6">
                        <label className="form-label small mb-0">Product name</label>
                        <input className="form-control form-control-sm" value={l.specs.productName} maxLength={300} onChange={(e) => updateSpecs(l.key, { productName: e.target.value })} />
                      </div>
                    )}
                    <div className="col-md-2">
                      <label className="form-label small mb-0">Battery health (%)</label>
                      <input
                        type="number" min={0} max={100} step="1" className="form-control form-control-sm"
                        value={l.batteryHealthPercent ?? ''}
                        placeholder={l.usbDeviceId ? 'not shared' : ''}
                        title={l.usbDeviceId && l.batteryHealthPercent == null ? "This phone does not share its battery health over USB. See it on the phone (Settings > Battery) and type it here." : undefined}
                        onChange={(e) => update(l.key, { batteryHealthPercent: e.target.value.trim() === '' ? null : Math.min(100, Math.max(0, Math.round(Number(e.target.value) || 0))) })}
                      />
                    </div>
                    <div className="col-md-2">
                      <label className="form-label small mb-0">Battery cycles</label>
                      <input
                        type="number" min={0} step="1" className="form-control form-control-sm"
                        value={l.batteryCycleCount ?? ''}
                        placeholder={l.usbDeviceId ? 'not shared' : ''}
                        title="How many times the battery has been fully charged (iPhone: Settings > Battery > Battery Health)"
                        onChange={(e) => update(l.key, { batteryCycleCount: e.target.value.trim() === '' ? null : Math.max(0, Math.round(Number(e.target.value) || 0)) })}
                      />
                    </div>
                  </div>
                  {l.usbDeviceId && l.batteryHealthPercent == null && l.condition !== 'New' && (
                    <div className="small text-muted mt-1">
                      <i className="ti ti-battery-2 me-1"></i>This phone does not share its battery health over USB: check it on the phone (Settings &gt; Battery) and type it in.
                    </div>
                  )}
                  {l.open && (
                    <div className="row g-2 mt-1 pt-2 border-top">
                      {SPEC_FIELDS.filter((f) => !(f.notIphone && isIphoneSpecs(l.specs))).map((f) => (
                        <div className="col-md-3" key={f.key}>
                          <label className="form-label small mb-0">{f.label}</label>
                          <input
                            type={f.type === 'number' ? 'number' : 'text'}
                            className="form-control form-control-sm"
                            value={(l.specs[f.key] as string | number | null) ?? ''}
                            onChange={(e) => updateSpecs(l.key, { [f.key]: f.type === 'number' ? intOrNull(e.target.value) : e.target.value } as Partial<MobileSpecs>)}
                          />
                        </div>
                      ))}
                      <div className="col-md-3">
                        <label className="form-label small mb-0">OS version / build</label>
                        <input className="form-control form-control-sm" value={l.osVersion} onChange={(e) => update(l.key, { osVersion: e.target.value })} />
                      </div>
                      {/* iOS has no separate security patch: its fixes come with the iOS version */}
                      {!isIphoneSpecs(l.specs) && (
                        <div className="col-md-3">
                          <label className="form-label small mb-0">Security patch</label>
                          <input className="form-control form-control-sm" value={l.securityPatch} onChange={(e) => update(l.key, { securityPatch: e.target.value })} />
                        </div>
                      )}
                    </div>
                  )}

                  {/* 2. what the shop fills in */}
                  <div className="small fw-semibold text-muted text-uppercase mt-3 mb-1 pt-2 border-top">Filled in by you</div>
                  <div className="row g-2">
                    <div className="col-md-2">
                      <label className="form-label small mb-0">Condition</label>
                      <select className="form-select form-select-sm" value={l.condition} onChange={(e) => update(l.key, { condition: e.target.value })}>
                        {CONDITIONS.map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </div>
                    {isIphoneSpecs(l.specs) && (
                      <div className="col-md-2">
                        <label className="form-label small mb-0">PTA status <span className="text-danger">*</span></label>
                        <select className="form-select form-select-sm" value={l.ptaStatus} onChange={(e) => update(l.key, { ptaStatus: e.target.value })}>
                          <option value="">Choose...</option>
                          {PTA_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                        </select>
                      </div>
                    )}
                    <div className="col-md-2">
                      <label className="form-label small mb-0">Color{isIphoneSpecs(l.specs) && <span className="text-danger"> *</span>}</label>
                      {(() => {
                        // an iPhone: only the colours its model came in; another phone: typed
                        const colors = iphoneColors(`${l.specs.model} ${l.specs.productName} ${l.match?.productName ?? ''}`);
                        if (!colors) return <input className="form-control form-control-sm" value={l.color} maxLength={100} onChange={(e) => update(l.key, { color: e.target.value })} />;
                        const options = l.color && !colors.includes(l.color) ? [l.color, ...colors] : colors;
                        return (
                          <select className="form-select form-select-sm" value={l.color} onChange={(e) => update(l.key, { color: e.target.value })}>
                            <option value="">Choose...</option>
                            {options.map((c) => <option key={c} value={c}>{c}</option>)}
                          </select>
                        );
                      })()}
                    </div>
                    <div className="col-md-2">
                      <label className="form-label small mb-0">Purchase price <span className="text-danger">*</span></label>
                      <input type="number" min={0} step="0.01" className="form-control form-control-sm" value={l.purchasePrice} onChange={(e) => update(l.key, { purchasePrice: e.target.value })} />
                    </div>
                    <div className="col-md-2">
                      <label className="form-label small mb-0">Sale price</label>
                      <input type="number" min={0} step="0.01" className="form-control form-control-sm" value={l.salePrice} onChange={(e) => update(l.key, { salePrice: e.target.value })} />
                    </div>
                    <div className="col-md-2">
                      <label className="form-label small mb-0">Warranty</label>
                      <select className="form-select form-select-sm" value={l.warranty} onChange={(e) => update(l.key, { warranty: e.target.value })}>
                        <option value="">No warranty</option>
                        {warranties.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
                      </select>
                      {warranties.length === 0
                        ? <small className="text-muted">Add warranties in <Link to="/warranty">Warranties</Link>.</small>
                        : l.warranty && <small className="text-muted">Starts on the day it is sold.</small>}
                    </div>
                  </div>
                  {/* what the shop makes on this phone at the sale price typed */}
                  <ProfitLine purchase={l.purchasePrice} sale={l.salePrice} className="mt-2" />
                </div>
              ))}
            </div>
            {lines.length > 0 && (
              <div className="card-footer">
                <div className="row g-2 align-items-end">
                  <div className="col-md-3">
                    <label className="form-label mb-0">Paid now</label>
                    <input type="number" min={0} step="0.01" className="form-control" value={paid} placeholder="0" onChange={(e) => setPaid(e.target.value)} />
                  </div>
                  <div className="col-md-3">
                    <label className="form-label mb-0">Method</label>
                    <select className="form-select" value={method} onChange={(e) => setMethod(e.target.value)}>
                      {PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>)}
                    </select>
                  </div>
                  <div className="col-md-3 text-md-center">
                    <div className="small text-muted">Due to supplier</div>
                    <div className="fw-bold">{money(Math.max(0, total - num(paid)))}</div>
                  </div>
                  <div className="col-md-3">
                    <button type="button" className="btn btn-primary w-100" disabled={saving} onClick={save}>
                      {saving ? <><span className="spinner-border spinner-border-sm me-1"></span>Saving...</> : <><i className="ti ti-check me-1"></i>Receive {lines.length} phone(s)</>}
                    </button>
                  </div>
                </div>
                {problems.length > 0 && <div className="small text-danger mt-2">{problems[0]}{problems.length > 1 ? ` (+${problems.length - 1} more)` : ''}</div>}
              </div>
            )}
          </div>
        </div>
      </div>
      <datalist id="iphone-models">{IPHONE_MODELS.map((m) => <option key={m} value={m} />)}</datalist>
    </>
  );
};

export default MobileStockIn;
