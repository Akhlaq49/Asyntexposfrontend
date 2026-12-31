import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import ConnectedPhonePanel from './ConnectedPhonePanel';
import type { MobileReading } from '../../services/INVT/usbDeviceService';

/** The phone spec fields of the product form (strings while editing) */
export interface MobileSpecsForm {
  isMobileDevice: boolean;
  ramGb: string;
  storageGb: string;
  chipset: string;
  cpuCores: string;
  operatingSystem: string;
  displaySize: string;
  displayResolution: string;
  refreshRateHz: string;
  rearCamera: string;
  frontCamera: string;
  batteryCapacityMah: string;
  network: string;
}

export const emptyMobileSpecsForm = (): MobileSpecsForm => ({
  isMobileDevice: false, ramGb: '', storageGb: '', chipset: '', cpuCores: '', operatingSystem: '', displaySize: '',
  displayResolution: '', refreshRateHz: '', rearCamera: '', frontCamera: '', batteryCapacityMah: '', network: '',
});

const str = (n: number | null | undefined) => (n == null ? '' : String(n));
const intOrNull = (s: string) => {
  const n = Math.floor(Number(s));
  return s.trim() === '' || !Number.isFinite(n) || n <= 0 ? null : n;
};

/** From a product (API) to the form */
export const mobileSpecsFormFrom = (p: Partial<Record<keyof MobileSpecsForm, unknown>>): MobileSpecsForm => ({
  isMobileDevice: Boolean(p.isMobileDevice),
  ramGb: str(p.ramGb as number | null),
  storageGb: str(p.storageGb as number | null),
  chipset: (p.chipset as string) || '',
  cpuCores: str(p.cpuCores as number | null),
  operatingSystem: (p.operatingSystem as string) || '',
  displaySize: (p.displaySize as string) || '',
  displayResolution: (p.displayResolution as string) || '',
  refreshRateHz: str(p.refreshRateHz as number | null),
  rearCamera: (p.rearCamera as string) || '',
  frontCamera: (p.frontCamera as string) || '',
  batteryCapacityMah: str(p.batteryCapacityMah as number | null),
  network: (p.network as string) || '',
});

/** From the form to the product payload (blank numbers = none) */
export const mobileSpecsPayload = (f: MobileSpecsForm) => ({
  isMobileDevice: f.isMobileDevice,
  ramGb: f.isMobileDevice ? intOrNull(f.ramGb) : null,
  storageGb: f.isMobileDevice ? intOrNull(f.storageGb) : null,
  chipset: f.isMobileDevice ? f.chipset : '',
  cpuCores: f.isMobileDevice ? intOrNull(f.cpuCores) : null,
  operatingSystem: f.isMobileDevice ? f.operatingSystem : '',
  displaySize: f.isMobileDevice ? f.displaySize : '',
  displayResolution: f.isMobileDevice ? f.displayResolution : '',
  refreshRateHz: f.isMobileDevice ? intOrNull(f.refreshRateHz) : null,
  rearCamera: f.isMobileDevice ? f.rearCamera : '',
  frontCamera: f.isMobileDevice ? f.frontCamera : '',
  batteryCapacityMah: f.isMobileDevice ? intOrNull(f.batteryCapacityMah) : null,
  network: f.isMobileDevice ? f.network : '',
});

/** A phone read over USB, as the form's spec fields */
export const mobileSpecsFormFromReading = (r: MobileReading): MobileSpecsForm => ({
  isMobileDevice: true,
  ramGb: str(r.specs.ramGb),
  storageGb: str(r.specs.storageGb),
  chipset: r.specs.chipset,
  cpuCores: str(r.specs.cpuCores),
  operatingSystem: r.specs.operatingSystem,
  displaySize: r.specs.displaySize,
  displayResolution: r.specs.displayResolution,
  refreshRateHz: str(r.specs.refreshRateHz),
  rearCamera: r.specs.rearCamera,
  frontCamera: r.specs.frontCamera,
  batteryCapacityMah: str(r.specs.batteryCapacityMah),
  network: r.specs.network,
});

/**
 * The same spec fields as Mobile Stock In. notIphone: an iPhone does not share it over USB, so Stock In does not ask
 * it for an iPhone and it is left out here too. Battery size (mAh) is kept with the product but not shown (only
 * battery health and cycles matter, per phone).
 */
const FIELDS: { key: Exclude<keyof MobileSpecsForm, 'isMobileDevice'>; label: string; number?: boolean; placeholder?: string; notIphone?: boolean }[] = [
  { key: 'ramGb', label: 'RAM (GB)', number: true, placeholder: '8', notIphone: true },
  { key: 'storageGb', label: 'Storage (GB)', number: true, placeholder: '256' },
  { key: 'chipset', label: 'Chipset / processor', placeholder: 'e.g. Snapdragon 8 Gen 2' },
  { key: 'cpuCores', label: 'CPU cores', number: true, notIphone: true },
  { key: 'operatingSystem', label: 'Operating system', placeholder: 'e.g. Android 15' },
  { key: 'displaySize', label: 'Display size', placeholder: 'e.g. 6.78 inches', notIphone: true },
  { key: 'displayResolution', label: 'Resolution', placeholder: 'e.g. 1260x2800', notIphone: true },
  { key: 'refreshRateHz', label: 'Refresh rate (Hz)', number: true, placeholder: '120', notIphone: true },
  { key: 'rearCamera', label: 'Rear camera', placeholder: 'e.g. 50 MP + 8 MP', notIphone: true },
  { key: 'frontCamera', label: 'Front camera', placeholder: 'e.g. 32 MP', notIphone: true },
  { key: 'network', label: 'Network', placeholder: 'e.g. 5G, Dual SIM', notIphone: true },
];

interface Props {
  value: MobileSpecsForm;
  onChange: (v: MobileSpecsForm) => void;
  /** A phone was read: the page also fills name, brand, model ... */
  onReadPhone: (r: MobileReading) => void;
  /** Phones in stock of this product (edit page) */
  unitsInStock?: number;
  /** An iPhone: only the fields Stock In asks for an iPhone */
  iphone?: boolean;
}

/** Product form section: "this product is a mobile phone" + its specs, which can be read from a connected phone */
const MobileSpecsSection: React.FC<Props> = ({ value, onChange, onReadPhone, unitsInStock, iphone = false }) => {
  const [showUsb, setShowUsb] = useState(false);
  const set = (patch: Partial<MobileSpecsForm>) => onChange({ ...value, ...patch });

  return (
    <div className="accordion-item border mb-4">
      <h2 className="accordion-header">
        <div className="accordion-button collapsed bg-white">
          <div className="d-flex align-items-center justify-content-between flex-fill flex-wrap gap-2">
            <h5 className="d-flex align-items-center mb-0">
              <i className="ti ti-device-mobile text-primary me-2"></i>
              <span>Mobile Phone Specs</span>
            </h5>
            <div className="d-flex align-items-center gap-3">
              <div className="form-check form-switch mb-0">
                <input className="form-check-input" type="checkbox" id="isMobileDevice" checked={value.isMobileDevice}
                  onChange={(e) => set({ isMobileDevice: e.target.checked })} />
                <label className="form-check-label" htmlFor="isMobileDevice">This product is a mobile phone</label>
              </div>
              <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => setShowUsb((s) => !s)}>
                <i className="ti ti-usb me-1"></i>{showUsb ? 'Hide' : 'Read from connected phone'}
              </button>
            </div>
          </div>
        </div>
      </h2>
      {(value.isMobileDevice || showUsb) && (
        <div className="accordion-collapse collapse show">
          <div className="accordion-body border-top">
            {showUsb && (
              <ConnectedPhonePanel compact actionLabel="Fill form from phone" onRead={(r) => { onReadPhone(r); setShowUsb(false); }} />
            )}
            {value.isMobileDevice && (
              <>
                <div className="alert alert-info py-2 small">
                  <i className="ti ti-info-circle me-1"></i>
                  A phone's stock is counted by its single units (serial / IMEI): add them with{' '}
                  <Link to="/mobile-stock-in">Mobile Stock In</Link> by connecting each phone.
                  {unitsInStock != null && <> In stock now: <strong>{unitsInStock}</strong>.</>}
                </div>
                <div className="row">
                  {FIELDS.filter((f) => !(iphone && f.notIphone)).map((f) => (
                    <div className="col-lg-3 col-sm-6 col-12" key={f.key}>
                      <div className="mb-3">
                        <label className="form-label">{f.label}</label>
                        <input
                          type={f.number ? 'number' : 'text'}
                          min={f.number ? 0 : undefined}
                          className="form-control"
                          placeholder={f.placeholder}
                          value={value[f.key]}
                          onChange={(e) => set({ [f.key]: e.target.value } as Partial<MobileSpecsForm>)}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default MobileSpecsSection;
