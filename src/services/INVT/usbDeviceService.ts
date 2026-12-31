/**
 * A phone's details as read over USB, and how they map to a POS product and stock unit.
 * Android phones are read in the browser itself over WebUSB (browserPhoneReader.ts + androidPhoneParsers.ts), with
 * nothing installed on the shop computer. iPhones are read by the Asyntex Phone Reader service installed on that
 * computer (iphoneReaderService.ts); both give this same shape.
 */

/* ---------- the reading (only the parts the POS uses) ---------- */

export type Availability = 'Available' | 'NotAvailable' | 'PermissionDenied' | 'NotSupported' | 'NotConnected';

export interface InfoValue<T> {
  value: T | null;
  status: Availability;
  reason?: string;
  source?: string;
}

export interface Section<T> {
  section: string;
  status: Availability;
  reason?: string;
  data: T | null;
}

export interface CameraDevice {
  facing: InfoValue<string>;
  megapixels: InfoValue<number>;
}

export interface UsbDeviceDetails {
  deviceId: string;
  platform: string;
  isAuthorized: boolean;
  authorizationStatus: string;
  authorizationHint?: string | null;
  identity: {
    manufacturer: InfoValue<string>;
    brand: InfoValue<string>;
    model: InfoValue<string>;
    deviceName: InfoValue<string>;
    codename: InfoValue<string>;
    productName: InfoValue<string>;
    serialNumber: InfoValue<string>;
    operatingSystem: InfoValue<string>;
    osVersion: InfoValue<string>;
    buildNumber: InfoValue<string>;
    securityPatchLevel: InfoValue<string>;
    imei: InfoValue<string>;
    /** second IMEI of a dual-SIM phone (older readers do not send it) */
    imei2?: InfoValue<string>;
  };
  hardware: Section<{
    cpuModel: InfoValue<string>;
    cpuCores: InfoValue<number>;
    chipset: InfoValue<string>;
    hardwarePlatform: InfoValue<string>;
    ramTotalBytes: InfoValue<number>;
    gpuRenderer: InfoValue<string>;
  }>;
  software: Section<{
    operatingSystem: InfoValue<string>;
    osVersion: InfoValue<string>;
    vendorSkin: InfoValue<string>;
    buildNumber: InfoValue<string>;
    securityPatchLevel: InfoValue<string>;
  }>;
  battery: Section<{
    levelPercent: InfoValue<number>;
    health: InfoValue<string>;
    designCapacityMah: InfoValue<number>;
    fullChargeCapacityMah: InfoValue<number>;
    capacityHealthPercent: InfoValue<number>;
    cycleCount: InfoValue<number>;
  }>;
  storage: Section<{
    internalTotalBytes: InfoValue<number>;
    physicalStorageBytes: InfoValue<number>;
  }>;
  network: Section<{
    simStatus: InfoValue<string[]>;
    networkType: InfoValue<string[]>;
    simOperator: InfoValue<string>;
  }>;
  display: Section<{
    resolution: InfoValue<string>;
    diagonalInches: InfoValue<number>;
    refreshRateHz: InfoValue<number>;
    supportedRefreshRatesHz: InfoValue<number[]>;
  }>;
  camera: Section<{ cameras: CameraDevice[] }>;
}

/* ---------- mapping to the POS product / unit ---------- */

/** What the POS keeps of a phone: product specs + this unit's identity (matches the backend MobileSpecsDto) */
export interface MobileSpecs {
  productName: string;
  brand: string;
  manufacturer: string;
  model: string;
  ramGb: number | null;
  storageGb: number | null;
  chipset: string;
  cpuCores: number | null;
  operatingSystem: string;
  displaySize: string;
  displayResolution: string;
  refreshRateHz: number | null;
  rearCamera: string;
  frontCamera: string;
  batteryCapacityMah: number | null;
  network: string;
}

export interface MobileReading {
  deviceId: string;
  platform: string;
  isAuthorized: boolean;
  /** what the user still has to do on the phone to give more details */
  hint: string | null;
  specs: MobileSpecs;
  serialNumber: string;
  imei: string;
  /** second IMEI (dual SIM), '' when there is none */
  imei2: string;
  osVersion: string;
  buildNumber: string;
  securityPatch: string;
  batteryHealthPercent: number | null;
  batteryCycleCount: number | null;
  batteryLevelPercent: number | null;
  /** fields that could not be read (shown so the user types them in) */
  missing: string[];
  raw: UsbDeviceDetails;
}

const v = <T,>(x: InfoValue<T> | undefined | null): T | null => (x && x.status === 'Available' ? (x.value as T) : null);
const sv = (x: InfoValue<string> | undefined | null) => (v(x) ?? '').toString().trim();
const sec = <T,>(s: Section<T> | undefined | null): T | null => (s && s.data ? s.data : null);

const RAM_SIZES = [1, 1.5, 2, 3, 4, 6, 8, 10, 12, 16, 18, 20, 24, 32];
const STORAGE_SIZES = [4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048];

/** Usable RAM (MemTotal) is below the advertised size: round up to the next size phones are sold with */
export const marketingRamGb = (bytes: number | null): number | null => {
  if (!bytes || bytes <= 0) return null;
  const gib = bytes / 1024 ** 3;
  const size = RAM_SIZES.find((s) => s >= gib * 0.98) ?? Math.ceil(gib);
  return Math.max(1, Math.round(size));
};

/** Storage is sold in decimal GB; the usable size is smaller (system partition) - round up to the advertised size */
export const marketingStorageGb = (physical: number | null, internalTotal: number | null): number | null => {
  const bytes = physical && physical > 0 ? physical : internalTotal && internalTotal > 0 ? internalTotal : null;
  if (!bytes) return null;
  const gb = bytes / 1e9;
  return STORAGE_SIZES.find((s) => s >= gb * 0.97) ?? Math.ceil(gb);
};

const cameraText = (cameras: CameraDevice[], facing: string) => {
  const mp = cameras
    .filter((c) => v(c.facing) === facing)
    .map((c) => v(c.megapixels))
    .filter((x): x is number => typeof x === 'number' && x > 0)
    .map((x) => Math.round(x));
  const unique = Array.from(new Set(mp)).sort((a, b) => b - a);
  return unique.length ? unique.map((m) => `${m} MP`).join(' + ') : '';
};

const networkText = (types: string[] | null, sims: string[] | null) => {
  const t = (types ?? []).join(',').toUpperCase();
  const gen = /NR|5G/.test(t) ? '5G' : /LTE|4G/.test(t) ? '4G' : /HSPA|UMTS|WCDMA|3G/.test(t) ? '3G' : '';
  const slots = (sims ?? []).length;
  return [gen, slots >= 2 ? 'Dual SIM' : slots === 1 ? 'Single SIM' : ''].filter(Boolean).join(', ');
};

export const readingFromDevice = (d: UsbDeviceDetails): MobileReading => {
  const id = d.identity;
  const hw = sec(d.hardware);
  const sw = sec(d.software);
  const bat = sec(d.battery);
  const st = sec(d.storage);
  const net = sec(d.network);
  const disp = sec(d.display);
  const cam = sec(d.camera);

  const brandRaw = sv(id.brand) || sv(id.manufacturer);
  const brand = brandRaw ? brandRaw.charAt(0).toUpperCase() + brandRaw.slice(1) : '';
  const model = sv(id.model);
  const ramGb = marketingRamGb(v(hw?.ramTotalBytes));
  const storageGb = marketingStorageGb(v(st?.physicalStorageBytes), v(st?.internalTotalBytes));

  // Android: a marketing name from getprop ("vivo V29"); iOS: the model is already the marketing name
  const marketing = id.deviceName?.source?.startsWith('getprop:') ? sv(id.deviceName) : '';
  const baseName = marketing
    ? (marketing.toLowerCase().startsWith(brand.toLowerCase()) ? marketing : `${brand} ${marketing}`)
    : [brand, model].filter(Boolean).join(' ');
  const productName = `${baseName}${ramGb && storageGb ? ` ${ramGb}GB/${storageGb}GB` : storageGb ? ` ${storageGb}GB` : ''}`.trim();

  const osName = sv(id.operatingSystem) || sv(sw?.operatingSystem);
  const osVer = sv(id.osVersion) || sv(sw?.osVersion);
  const os = osVer.toLowerCase().startsWith(osName.toLowerCase()) ? osVer : [osName, osVer].filter(Boolean).join(' ');
  const skin = sv(sw?.vendorSkin);

  const refreshRates = (v(disp?.supportedRefreshRatesHz) ?? []).filter((x) => x > 0);
  const refresh = refreshRates.length ? Math.max(...refreshRates) : v(disp?.refreshRateHz);
  const diag = v(disp?.diagonalInches);

  const specs: MobileSpecs = {
    productName,
    brand,
    manufacturer: sv(id.manufacturer),
    model,
    ramGb,
    storageGb,
    chipset: sv(hw?.chipset) || sv(hw?.cpuModel) || sv(hw?.hardwarePlatform),
    cpuCores: v(hw?.cpuCores),
    operatingSystem: skin ? `${os} (${skin})` : os,
    displaySize: diag ? `${diag.toFixed(2)} inches` : '',
    displayResolution: sv(disp?.resolution),
    refreshRateHz: refresh ? Math.round(refresh) : null,
    rearCamera: cam ? cameraText(cam.cameras ?? [], 'Back') : '',
    frontCamera: cam ? cameraText(cam.cameras ?? [], 'Front') : '',
    batteryCapacityMah: v(bat?.designCapacityMah),
    network: networkText(v(net?.networkType), v(net?.simStatus)),
  };

  const serialNumber = sv(id.serialNumber);
  const imei = sv(id.imei);
  const imei2 = sv(id.imei2);
  const health = v(bat?.capacityHealthPercent);
  const missing: string[] = [];
  if (!serialNumber && !imei) missing.push('Serial / IMEI');
  else if (!imei) missing.push('IMEI');
  if (!model) missing.push('Model');
  // an iPhone does not share its RAM, and it is not asked for one
  if (!ramGb && !isIphoneSpecs(specs)) missing.push('RAM');
  if (!storageGb) missing.push('Storage');

  return {
    deviceId: d.deviceId,
    platform: d.platform,
    isAuthorized: d.isAuthorized,
    hint: d.authorizationHint ?? null,
    specs,
    serialNumber,
    imei,
    imei2: imei2 !== imei ? imei2 : '',
    osVersion: os,
    buildNumber: sv(id.buildNumber) || sv(sw?.buildNumber),
    securityPatch: sv(id.securityPatchLevel) || sv(sw?.securityPatchLevel),
    batteryHealthPercent: typeof health === 'number' ? Math.round(health) : null,   // a whole percent (88.7 -> 89)
    batteryCycleCount: v(bat?.cycleCount),
    batteryLevelPercent: v(bat?.levelPercent),
    missing,
    raw: d,
  };
};

/** The phone is an iPhone (read by the reader, or typed by hand as Apple / iPhone) */
export const isIphoneSpecs = (s: Pick<MobileSpecs, 'brand' | 'manufacturer' | 'model' | 'productName'>): boolean =>
  /\bapple\b/i.test(`${s.brand} ${s.manufacturer}`) || /iphone/i.test(`${s.model} ${s.productName}`);
