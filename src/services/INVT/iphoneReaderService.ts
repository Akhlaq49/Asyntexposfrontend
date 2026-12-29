/**
 * iPhones can't be read by a browser, so they are read by the Asyntex Phone Reader: a small Windows Service installed
 * on the shop computer from the "Install iPhone reader" button (AsyntexPhoneReader-Setup.exe, served with this site
 * from public/downloads). It listens on localhost only and answers this site only. Android phones don't need it
 * (browserPhoneReader.ts).
 *
 * After installing, the POS pairs by itself: GET /api/pair gives the key to this site's origin only. The reader's
 * address and key are then kept in this browser.
 */
import { readingFromDevice, type InfoValue, type MobileReading, type UsbDeviceDetails } from './usbDeviceService';

const URL_KEY = 'phoneReader.url';
const KEY_KEY = 'phoneReader.apiKey';

export const DEFAULT_READER_URL = 'http://localhost:5041';

/** The installer the POS offers for download (built by UsbMobileDeviceInfo/installer/Build-PhoneReaderPackage.ps1) */
export const READER_SETUP_URL: string =
  (import.meta.env?.VITE_PHONE_READER_SETUP_URL as string | undefined) || '/downloads/AsyntexPhoneReader-Setup.exe';

/** A Mac computer. An iPad also says "Macintosh", but it has a touch screen (and can't run the reader) */
export const isMacComputer = (nav: Pick<Navigator, 'userAgent' | 'maxTouchPoints'> = navigator) =>
  /Macintosh|Mac OS X/.test(nav.userAgent) && !(nav.maxTouchPoints > 1);

/**
 * On a Mac the reader is installed from Terminal (a downloaded program from Windows can't be opened there):
 * install-mac.sh (built by UsbMobileDeviceInfo/installer/mac/Build-MacPackage.ps1) downloads it from this site's
 * /downloads and lets only this site use it.
 */
export const macInstallCommand = (origin: string = window.location.origin) => {
  const site = origin.replace(/\/+$/, '');
  return `curl -fsSL ${site}/downloads/install-mac.sh | bash -s -- ${site}`;
};

export interface ReaderSettings {
  url: string;
  apiKey: string;
}

export const getReaderSettings = (): ReaderSettings => ({
  url: (localStorage.getItem(URL_KEY) || DEFAULT_READER_URL).trim().replace(/\/+$/, ''),
  apiKey: (localStorage.getItem(KEY_KEY) || '').trim(),
});

export const saveReaderSettings = (s: ReaderSettings) => {
  localStorage.setItem(URL_KEY, s.url.trim().replace(/\/+$/, '') || DEFAULT_READER_URL);
  localStorage.setItem(KEY_KEY, s.apiKey.trim());
};

/** The key is set: this computer has the reader installed */
export const readerConfigured = () => getReaderSettings().apiKey.length > 0;

export interface ReaderDevice {
  deviceId: string;
  platform: string;
  manufacturer: InfoValue<string>;
  model: InfoValue<string>;
  deviceName: InfoValue<string>;
  osVersion: InfoValue<string>;
  authorizationStatus: string;
  isAuthorized: boolean;
}

interface ReaderDeviceList {
  count: number;
  devices: ReaderDevice[];
  providers: { name: string; platform: string; isAvailable: boolean; error?: string | null }[];
}

export class ReaderError extends Error {
  constructor(message: string, public readonly kind: 'offline' | 'unauthorized' | 'notAllowed' | 'notFound' | 'notTrusted' | 'other') {
    super(message);
  }
}

/** How to let this website reach the reader: Chrome / Edge ask each website once ("local network access") */
export const ALLOW_LOCAL_ACCESS_TEXT =
  'click the icon left of the web address > Site settings > "Local network access" (or "Apps on device") > Allow, then reload this page';

const OFFLINE_TEXT =
  `The iPhone reader is not answering this page. If it is installed already (no need to install it again), the browser is blocking this website from it: ${ALLOW_LOCAL_ACCESS_TEXT}. Otherwise press "Install iPhone reader".`;

/**
 * True when the browser was told not to let this website reach programs on this computer (the reader on localhost).
 * Chrome / Edge name the permission "local-network-access" (older: "loopback-network"); other browsers have none.
 */
export async function localAccessBlocked(): Promise<boolean> {
  const permissions = typeof navigator !== 'undefined' ? navigator.permissions : undefined;
  if (!permissions?.query) return false;
  for (const name of ['local-network-access', 'loopback-network']) {
    try {
      if ((await permissions.query({ name } as unknown as PermissionDescriptor)).state === 'denied') return true;
    } catch {
      // this browser does not know the permission
    }
  }
  return false;
}

/** Shown when the browser blocks this website from the reader */
export const blockedText = (site: string = window.location.host) =>
  `This browser blocks ${site} from the iPhone reader on this computer. The reader is fine and does not need installing again: ${ALLOW_LOCAL_ACCESS_TEXT}.`;

async function send(path: string, method: 'GET' | 'POST', timeoutMs: number, withKey: boolean): Promise<Response> {
  const { url, apiKey } = getReaderSettings();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(`${url}${path}`, { method, headers: withKey ? { 'X-Api-Key': apiKey } : {}, signal: ctrl.signal, cache: 'no-store' });
  } catch {
    throw new ReaderError(OFFLINE_TEXT, 'offline');
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Gets the key from the reader installed on this computer and keeps it. The reader hands it only to the website
 * it was installed for (checked by the browser's Origin header). Returns false when no reader is running.
 */
export async function pairReader(timeoutMs = 3000): Promise<boolean> {
  let res: Response;
  try {
    res = await send('/api/pair', 'GET', timeoutMs, false);
  } catch {
    return false;
  }
  if (res.status === 403) {
    throw new ReaderError('The iPhone reader on this computer was installed for another POS address. Press "Install iPhone reader" here to install it again.', 'notAllowed');
  }
  if (!res.ok) throw new ReaderError(`The iPhone reader answered ${res.status} while connecting.`, 'other');
  const { key } = (await res.json()) as { key?: string };
  if (!key) return false;
  saveReaderSettings({ url: getReaderSettings().url, apiKey: key });
  return true;
}

/** The reader version the Setup on this POS installs; older readers miss features (1.1.0: second IMEI of iPhones; 1.2.0: answers POS at https://pos.novaphonesbwp.com; 1.3.0: iPhone 17 / Air / 17e names; 1.4.0: battery health and capacity of newer iPhones) */
export const LATEST_READER_VERSION = '1.4.0';

/** True when version a is older than version b ("1.0.0" < "1.1.0") */
export const isOlderVersion = (a: string, b: string) => {
  const pa = a.split('.').map((x) => parseInt(x, 10) || 0);
  const pb = b.split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) < (pb[i] ?? 0);
  }
  return false;
};

/** Version of the reader running on this computer, or null when it does not answer */
export async function readerVersion(timeoutMs = 3000): Promise<string | null> {
  try {
    const res = await send('/api/pair', 'GET', timeoutMs, false);
    if (!res.ok) return null;
    const { version } = (await res.json()) as { version?: string };
    return version || null;
  } catch {
    return null;
  }
}

async function call<T>(path: string, method: 'GET' | 'POST' = 'GET', timeoutMs = 20_000): Promise<T> {
  let res = await send(path, method, timeoutMs, true);
  // installed again since this browser paired (new key): pair again once
  if (res.status === 401 && (await pairReader().catch(() => false))) res = await send(path, method, timeoutMs, true);
  if (res.status === 401) throw new ReaderError('The iPhone reader refused this browser. Press "Install iPhone reader" to set it up again.', 'unauthorized');
  if (res.status === 404) throw new ReaderError('The iPhone was unplugged. Plug it in again.', 'notFound');
  if (!res.ok) throw new ReaderError(`The iPhone reader answered ${res.status}.`, 'other');
  return (await res.json()) as T;
}

/** iPhones / iPads the reader sees now; the reader also lists other USB devices, those are left out */
export const listIphones = async (timeoutMs = 4000) => {
  const list = await call<ReaderDeviceList>('/api/devices', 'GET', timeoutMs);
  const apple = list.providers.find((p) => p.platform === 'iOS' || /apple|ios/i.test(p.name));
  return {
    devices: list.devices.filter((d) => d.platform === 'iOS'),
    toolsProblem: apple && !apple.isAvailable ? apple.error || 'The iPhone tools are missing from the reader.' : null,
  };
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const TRUST_WAIT_MS = 90_000;

/**
 * Reads one iPhone. When it is not trusted yet, the reader asks the iPhone for "Trust This Computer?" and this
 * keeps asking again (every 3 s) until the user taps Trust and enters the passcode.
 */
export async function readIphone(deviceId: string, onWaitingForTrust: () => void): Promise<MobileReading> {
  const id = encodeURIComponent(deviceId);
  let details = await call<UsbDeviceDetails>(`/api/devices/${id}`);
  const started = Date.now();
  while (!details.isAuthorized && Date.now() - started < TRUST_WAIT_MS) {
    onWaitingForTrust();
    await sleep(3000);
    details = await call<UsbDeviceDetails>(`/api/devices/${id}/refresh`, 'POST');
  }
  if (!details.isAuthorized) {
    throw new ReaderError(details.authorizationHint || 'Unlock the iPhone, tap "Trust" and enter the passcode, then press Read phone again.', 'notTrusted');
  }
  return readingFromDevice(details);
}
