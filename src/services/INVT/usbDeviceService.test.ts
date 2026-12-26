import { describe, expect, it } from 'vitest';
import { isIphoneSpecs, marketingRamGb, marketingStorageGb, readingFromDevice, type UsbDeviceDetails } from './usbDeviceService';

const ok = <T,>(value: T, source = 'getprop') => ({ value, status: 'Available' as const, source });
const no = <T,>() => ({ value: null as T | null, status: 'PermissionDenied' as const, reason: 'Allow USB debugging' });
const section = <T,>(data: T) => ({ section: 'x', status: 'Available' as const, data });

/** A full reading of an Android phone (vivo V2310) */
const vivo = (): UsbDeviceDetails => ({
  deviceId: '10FE1606FM000T7',
  platform: 'Android',
  isAuthorized: true,
  authorizationStatus: 'Authorized',
  identity: {
    manufacturer: ok('vivo'),
    brand: ok('vivo'),
    model: ok('V2310'),
    deviceName: ok('vivo V29', 'getprop:ro.product.marketname'),
    codename: ok('PD2317'),
    productName: ok('PD2317'),
    serialNumber: ok('10FE1606FM000T7'),
    operatingSystem: ok('Android'),
    osVersion: ok('15'),
    buildNumber: ok('PD2317KF_EX_A_15.2.24.1.W20'),
    securityPatchLevel: ok('2026-08-01'),
    imei: no<string>(),
  },
  hardware: section({
    cpuModel: ok('Qualcomm SM7475'), cpuCores: ok(8), chipset: ok('SM7475'), hardwarePlatform: ok('taro'),
    ramTotalBytes: ok(7_700_000_000), gpuRenderer: ok('Adreno 725'),
  }),
  software: section({ operatingSystem: ok('Android'), osVersion: ok('15'), vendorSkin: ok('Funtouch OS 15'), buildNumber: ok('b'), securityPatchLevel: ok('2026-08-01') }),
  battery: section({
    levelPercent: ok(64), health: ok('Good'), designCapacityMah: ok(4600), fullChargeCapacityMah: ok(4510),
    capacityHealthPercent: ok(98.04), cycleCount: ok(12),
  }),
  storage: section({ internalTotalBytes: ok(236_000_000_000), physicalStorageBytes: ok(256_060_514_304) }),
  network: section({ simStatus: ok(['READY', 'ABSENT']), networkType: ok(['NR', 'Unknown']), simOperator: ok('Jazz') }),
  display: section({ resolution: ok('1260x2800'), diagonalInches: ok(6.781), refreshRateHz: ok(60), supportedRefreshRatesHz: ok([60, 90, 120]) }),
  camera: section({
    cameras: [
      { facing: ok('Back'), megapixels: ok(50.3) },
      { facing: ok('Back'), megapixels: ok(8) },
      { facing: ok('Back'), megapixels: ok(50.3) },
      { facing: ok('Front'), megapixels: ok(50) },
    ],
  }),
});

describe('USB device reading -> POS product / unit', () => {
  it('maps an authorized Android phone to product specs and unit identity', () => {
    const r = readingFromDevice(vivo());
    expect(r.specs.productName).toBe('vivo V29 8GB/256GB');
    expect(r.specs.brand).toBe('Vivo');
    expect(r.specs.model).toBe('V2310');
    expect(r.specs.ramGb).toBe(8);
    expect(r.specs.storageGb).toBe(256);
    expect(r.specs.chipset).toBe('SM7475');
    expect(r.specs.operatingSystem).toBe('Android 15 (Funtouch OS 15)');
    expect(r.specs.displaySize).toBe('6.78 inches');
    expect(r.specs.refreshRateHz).toBe(120);
    expect(r.specs.rearCamera).toBe('50 MP + 8 MP');
    expect(r.specs.frontCamera).toBe('50 MP');
    expect(r.specs.batteryCapacityMah).toBe(4600);
    expect(r.specs.network).toBe('5G, Dual SIM');
    expect(r.serialNumber).toBe('10FE1606FM000T7');
    expect(r.imei).toBe('');
    expect(r.batteryHealthPercent).toBe(98);
    expect(r.missing).toEqual(['IMEI']);
  });

  it('an unauthorized phone gives only what Windows reports and lists what to type', () => {
    const d = vivo();
    d.isAuthorized = false;
    d.identity.model = no<string>();
    d.identity.serialNumber = no<string>();
    d.hardware = { section: 'Hardware', status: 'PermissionDenied', data: null };
    d.storage = { section: 'Storage', status: 'PermissionDenied', data: null };
    const r = readingFromDevice(d);
    expect(r.specs.ramGb).toBeNull();
    expect(r.missing).toEqual(['Serial / IMEI', 'Model', 'RAM', 'Storage']);
  });

  it('rounds usable sizes up to the advertised ones', () => {
    expect(marketingRamGb(5.6 * 1024 ** 3)).toBe(6);
    expect(marketingRamGb(11.2 * 1024 ** 3)).toBe(12);
    expect(marketingStorageGb(null, 110e9)).toBe(128);
    expect(marketingStorageGb(512.1e9, null)).toBe(512);
    expect(marketingStorageGb(null, null)).toBeNull();
  });
});

describe('isIphoneSpecs', () => {
  const s = (p: Partial<{ brand: string; manufacturer: string; model: string; productName: string }>) =>
    ({ brand: '', manufacturer: '', model: '', productName: '', ...p });
  it('knows an iPhone read by the reader or typed by hand', () => {
    expect(isIphoneSpecs(s({ brand: 'Apple', model: 'iPhone 13 Pro' }))).toBe(true);
    expect(isIphoneSpecs(s({ manufacturer: 'Apple Inc.' }))).toBe(true);
    expect(isIphoneSpecs(s({ productName: 'iPhone 15 128GB' }))).toBe(true);
  });
  it('an Android phone, or a line not filled in yet, keeps every field', () => {
    expect(isIphoneSpecs(s({ brand: 'Vivo', model: 'V2310', productName: 'vivo V29 8GB/256GB' }))).toBe(false);
    expect(isIphoneSpecs(s({}))).toBe(false);
  });
});
