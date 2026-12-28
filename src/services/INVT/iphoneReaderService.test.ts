import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LATEST_READER_VERSION, ReaderError, getReaderSettings, isMacComputer, localAccessBlocked, isOlderVersion, listIphones, macInstallCommand, pairReader, readIphone, readerConfigured, readerVersion, saveReaderSettings } from './iphoneReaderService';

const av = (value: unknown, source = 'lockdown') => ({ value, status: 'Available', source });
const na = { value: null, status: 'NotAvailable', reason: 'n/a' };

const iphone = (authorized: boolean) => ({
  deviceId: '00008110-001A2B3C4D5E801E',
  platform: 'iOS',
  isAuthorized: authorized,
  authorizationStatus: authorized ? 'Authorized' : 'Unauthorized',
  authorizationHint: authorized ? null : 'Tap Trust on the iPhone.',
  identity: {
    manufacturer: av('Apple'),
    brand: av('Apple'),
    model: av('iPhone 14 Pro'),
    deviceName: av("Ali's iPhone", 'lockdown:DeviceName'),
    codename: na,
    productName: na,
    serialNumber: authorized ? av('F2LXK0ABCD12') : na,
    operatingSystem: av('iOS'),
    osVersion: av('17.4.1'),
    buildNumber: av('21E236'),
    securityPatchLevel: na,
    imei: authorized ? av('356789104523456') : na,
    imei2: authorized ? av('356789104523464', 'lockdown:InternationalMobileEquipmentIdentity2') : na,
  },
  hardware: { section: 'hardware', status: 'Available', data: { cpuModel: na, cpuCores: na, chipset: av('A16 Bionic'), hardwarePlatform: na, ramTotalBytes: na, gpuRenderer: na } },
  software: null,
  battery: { section: 'battery', status: 'Available', data: { levelPercent: av(64), health: na, designCapacityMah: av(3200), fullChargeCapacityMah: av(2912), capacityHealthPercent: av(91), cycleCount: av(412) } },
  storage: { section: 'storage', status: 'Available', data: { internalTotalBytes: na, physicalStorageBytes: av(256e9) } },
  network: null,
  display: null,
  camera: null,
});

/** the tests run without a browser: a localStorage of our own */
const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  clear: () => store.clear(),
});

const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));

describe('iphoneReaderService', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('keeps the reader address and key in this browser', () => {
    expect(readerConfigured()).toBe(false);
    saveReaderSettings({ url: 'http://localhost:5050/', apiKey: ' pr-abc ' });
    expect(getReaderSettings()).toEqual({ url: 'http://localhost:5050', apiKey: 'pr-abc' });
    expect(readerConfigured()).toBe(true);
  });

  it('lists only iPhones, with the key', async () => {
    saveReaderSettings({ url: 'http://localhost:5041', apiKey: 'pr-abc' });
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(() =>
      json({ count: 2, devices: [{ ...iphone(true), platform: 'iOS' }, { deviceId: 'X', platform: 'Android' }], providers: [{ name: 'apple', platform: 'iOS', isAvailable: true }] }),
    );
    const { devices, toolsProblem } = await listIphones();
    expect(devices.map((d) => d.deviceId)).toEqual(['00008110-001A2B3C4D5E801E']);
    expect(toolsProblem).toBeNull();
    expect((fetchMock.mock.calls[0][1]!.headers as Record<string, string>)['X-Api-Key']).toBe('pr-abc');
  });

  it('waits for Trust, then fills the reading', async () => {
    saveReaderSettings({ url: 'http://localhost:5041', apiKey: 'pr-abc' });
    const answers = [iphone(false), iphone(false), iphone(true)];
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(() => json(answers.shift()));
    const waiting = vi.fn();
    const promise = readIphone('00008110-001A2B3C4D5E801E', waiting);
    await vi.advanceTimersByTimeAsync(7000);
    const r = await promise;
    expect(waiting).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls.map((c) => [String(c[0]).replace('http://localhost:5041', ''), c[1]!.method])).toEqual([
      ['/api/devices/00008110-001A2B3C4D5E801E', 'GET'],
      ['/api/devices/00008110-001A2B3C4D5E801E/refresh', 'POST'],
      ['/api/devices/00008110-001A2B3C4D5E801E/refresh', 'POST'],
    ]);
    expect(r.platform).toBe('iOS');
    expect(r.imei).toBe('356789104523456');
    expect(r.serialNumber).toBe('F2LXK0ABCD12');
    expect(r.specs).toMatchObject({ brand: 'Apple', model: 'iPhone 14 Pro', storageGb: 256, chipset: 'A16 Bionic', batteryCapacityMah: 3200, operatingSystem: 'iOS 17.4.1' });
    expect(r.specs.productName).toBe('Apple iPhone 14 Pro 256GB');
    expect(r.batteryHealthPercent).toBe(91);
    expect(r.batteryCycleCount).toBe(412);
    // an iPhone does not share its RAM and it is not asked, so nothing is left to type
    expect(r.missing).toEqual([]);
  });

  it('explains a refused key and a reader that is not running', async () => {
    saveReaderSettings({ url: 'http://localhost:5041', apiKey: 'wrong' });
    // 401, then pairing again is refused too (installed for another site)
    vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => json({}, 401))
      .mockImplementationOnce(() => json({}, 403))
      .mockImplementationOnce(() => Promise.reject(new TypeError('Failed to fetch')));
    await expect(listIphones()).rejects.toMatchObject({ kind: 'unauthorized' });
    const offline = await listIphones().catch((e) => e);
    expect(offline).toBeInstanceOf(ReaderError);
    expect(offline.kind).toBe('offline');
  });

  it('pairs by itself: takes the key from the reader, without sending one', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(() => json({ key: 'pr-from-reader-0123456789', version: '1.0.0' }));
    expect(await pairReader()).toBe(true);
    expect(String(fetchMock.mock.calls[0][0])).toBe('http://localhost:5041/api/pair');
    expect(fetchMock.mock.calls[0][1]!.headers).toEqual({});
    expect(getReaderSettings().apiKey).toBe('pr-from-reader-0123456789');
  });

  it('pairing: no reader running is false, a reader for another site is an error', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => Promise.reject(new TypeError('Failed to fetch')))
      .mockImplementationOnce(() => json({}, 403));
    expect(await pairReader()).toBe(false);
    await expect(pairReader()).rejects.toMatchObject({ kind: 'notAllowed' });
    expect(readerConfigured()).toBe(false);
  });

  it('pairs again when the reader was reinstalled with a new key', async () => {
    saveReaderSettings({ url: 'http://localhost:5041', apiKey: 'pr-old-key' });
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => json({}, 401))
      .mockImplementationOnce(() => json({ key: 'pr-new-key-0123456789' }))
      .mockImplementationOnce(() => json({ count: 0, devices: [], providers: [] }));
    expect((await listIphones()).devices).toEqual([]);
    expect((fetchMock.mock.calls[2][1]!.headers as Record<string, string>)['X-Api-Key']).toBe('pr-new-key-0123456789');
  });

  it('fills the second IMEI of a dual-SIM iPhone', async () => {
    saveReaderSettings({ url: 'http://localhost:5041', apiKey: 'pr-abc' });
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => json(iphone(true)));
    const r = await readIphone('00008110-001A2B3C4D5E801E', vi.fn());
    expect(r.imei).toBe('356789104523456');
    expect(r.imei2).toBe('356789104523464');
  });

  it('compares reader versions and reads the running one', async () => {
    expect(isOlderVersion('1.0.0', LATEST_READER_VERSION)).toBe(true);
    expect(isOlderVersion('1.1.0', '1.1.0')).toBe(false);
    expect(isOlderVersion('1.10.0', '1.9.0')).toBe(false);
    expect(isOlderVersion('1.1', '1.1.1')).toBe(true);
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => json({ key: 'k', version: '1.0.0' }));
    expect(await readerVersion()).toBe('1.0.0');
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.reject(new TypeError('offline')));
    expect(await readerVersion()).toBeNull();
  });
});


describe('iPhone reader on a Mac', () => {
  it('knows a Mac from Windows and from an iPad', () => {
    expect(isMacComputer({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131', maxTouchPoints: 0 })).toBe(true);
    expect(isMacComputer({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605', maxTouchPoints: 5 })).toBe(false);
    expect(isMacComputer({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131', maxTouchPoints: 0 })).toBe(false);
  });

  it('gives the Terminal command for this POS address', () => {
    expect(macInstallCommand('https://pos.novaphonesbwp.com/')).toBe(
      'curl -fsSL https://pos.novaphonesbwp.com/downloads/install-mac.sh | bash -s -- https://pos.novaphonesbwp.com',
    );
  });
});

describe('browser blocking the reader', () => {
  afterEach(() => vi.unstubAllGlobals());

  const withPermission = (states: Record<string, PermissionState | 'unknown'>) =>
    vi.stubGlobal('navigator', {
      permissions: {
        query: ({ name }: { name: string }) =>
          states[name] === undefined || states[name] === 'unknown' ? Promise.reject(new TypeError('unknown permission')) : Promise.resolve({ state: states[name] }),
      },
    });

  it('sees when this website is not allowed to reach the computer', async () => {
    withPermission({ 'local-network-access': 'denied' });
    expect(await localAccessBlocked()).toBe(true);
    withPermission({ 'local-network-access': 'unknown', 'loopback-network': 'denied' });
    expect(await localAccessBlocked()).toBe(true);
  });

  it('is not blocked when allowed, still to be asked, or unknown to the browser', async () => {
    withPermission({ 'local-network-access': 'granted' });
    expect(await localAccessBlocked()).toBe(false);
    withPermission({ 'local-network-access': 'prompt' });
    expect(await localAccessBlocked()).toBe(false);
    withPermission({});
    expect(await localAccessBlocked()).toBe(false);
  });
});
