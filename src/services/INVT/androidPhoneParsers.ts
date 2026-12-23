/**
 * Turns the text an Android phone prints over ADB (getprop, /proc, dumpsys ...) into the phone details the POS uses.
 * Runs entirely in the browser: the phone is read over WebUSB (see browserPhoneReader.ts), no local service is needed.
 *
 * Each value carries where it came from, or why it is missing, so the stock-in screen can tell the user what to type in.
 */
import type { Availability, InfoValue, UsbDeviceDetails } from './usbDeviceService';

/* ---------- the one shell script run on the phone ---------- */

/** Marker line printed before each part of the script ("@@UMDI:name") */
export const SECTION_MARKER = '@@UMDI:';

const PARTS: [string, string][] = [
  ['props', 'getprop'],
  ['devicename', 'settings get global device_name 2>/dev/null'],
  ['imei', 'service call iphonesubinfo 1 s16 com.android.shell 2>&1'],
  // getDeviceIdForPhone(slot, package): the IMEI of SIM slot 1 / 2 (dual-SIM phones); a call the phone does not know just fails
  ['imeislot0', 'service call iphonesubinfo 4 i32 0 s16 com.android.shell 2>&1'],
  ['imeislot1', 'service call iphonesubinfo 4 i32 1 s16 com.android.shell 2>&1'],
  ['cpuinfo', 'cat /proc/cpuinfo'],
  ['possible', 'cat /sys/devices/system/cpu/possible'],
  ['cpus', 'for c in /sys/devices/system/cpu/cpu[0-9]*; do echo "${c##*/} $(cat $c/cpufreq/cpuinfo_max_freq 2>/dev/null) $(cat $c/cpufreq/cpuinfo_min_freq 2>/dev/null)"; done'],
  ['meminfo', 'cat /proc/meminfo'],
  ['gles', "dumpsys SurfaceFlinger 2>/dev/null | grep -m 1 'GLES:'"],
  ['battery', 'dumpsys battery'],
  ['design', 'cat /sys/class/power_supply/battery/charge_full_design 2>&1'],
  ['full', 'cat /sys/class/power_supply/battery/charge_full 2>&1'],
  ['cycles', 'cat /sys/class/power_supply/battery/cycle_count 2>&1'],
  ['supplies', 'for p in /sys/class/power_supply/*; do for f in cycle_count charge_full charge_full_design; do v=$(cat $p/$f 2>/dev/null) && [ -n "$v" ] && echo "${p##*/}/$f $v"; done; done'],
  ['hal', "dumpsys android.hardware.health.IHealth/default 2>/dev/null | grep -o -E '(batteryStateOfHealth|batteryCycleCount|batteryFullChargeUah|batteryFullChargeDesignCapacityUah)[:=] ?-?[0-9]+' | head -n 8"],
  ['stats', "dumpsys batterystats 2>/dev/null | grep -m 3 'learned battery capacity'"],
  ['df', 'df -k 2>/dev/null'],
  ['blocks', 'for b in /sys/block/sd? /sys/block/mmcblk?; do [ -e $b/size ] && echo "${b##*/} $(cat $b/size) $(cat $b/removable 2>/dev/null) $(cat $b/device/type 2>/dev/null)"; done 2>/dev/null'],
  ['wm', 'wm size; wm density'],
  ['display', "dumpsys display 2>/dev/null | grep -E 'DisplayDeviceInfo|mBaseDisplayInfo' | head -n 4"],
  ['camera', 'dumpsys media.camera 2>&1'],
];

/** Read-only commands only: nothing on the phone is changed */
export const PHONE_SCRIPT = PARTS.map(([name, cmd]) => `echo '${SECTION_MARKER}${name}'; ${cmd}`).join('; ');

/* ---------- helpers ---------- */

const avail = <T,>(value: T, source: string): InfoValue<T> => ({ value, status: 'Available', source });
const missing = <T,>(reason: string, status: Availability = 'NotAvailable'): InfoValue<T> => ({ value: null, status, reason });
const isAvail = <T,>(x: InfoValue<T>) => x.status === 'Available' && x.value !== null;
const firstAvail = <T,>(fallback: InfoValue<T>, ...values: InfoValue<T>[]) => values.find(isAvail) ?? fallback;
const fromString = (value: string | null | undefined, source: string, reason = 'The device did not report this value.') =>
  value && value.trim() ? avail(value.trim(), source) : missing<string>(reason);

const SHELL_DENIED = 'Not readable by the ADB shell user on this device.';

export const parseLong = (value: string | null | undefined): number | null =>
  value != null && /^\s*-?\d+\s*$/.test(value) ? parseInt(value, 10) : null;
export const parseDouble = (value: string | null | undefined): number | null => {
  if (value == null || !/^\s*-?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/.test(value)) return null;
  return parseFloat(value);
};
const round = (x: number, digits: number) => Math.round(x * 10 ** digits) / 10 ** digits;
const lines = (text: string) => text.replace(/\r/g, '').split('\n');

/** Splits the script output into its "@@UMDI:name" parts */
export class ShellSections {
  private constructor(private readonly parts: Map<string, string>) {}

  static parse(output: string): ShellSections {
    const parts = new Map<string, string>();
    let current: string | null = null;
    let buffer: string[] = [];
    for (const raw of lines(output)) {
      if (raw.startsWith(SECTION_MARKER)) {
        if (current !== null) parts.set(current, buffer.join(''));
        current = raw.slice(SECTION_MARKER.length).trim();
        buffer = [];
        continue;
      }
      if (current !== null) buffer.push(raw + '\n');
    }
    if (current !== null) parts.set(current, buffer.join(''));
    return new ShellSections(parts);
  }

  get(name: string): string {
    return this.parts.get(name) ?? '';
  }

  keyValues(name: string): Map<string, string> {
    const result = new Map<string, string>();
    for (const line of this.get(name).split('\n')) {
      const eq = line.indexOf('=');
      if (eq > 0) result.set(line.slice(0, eq).trim(), line.slice(eq + 1).trim());
    }
    return result;
  }
}

/** "[key]: [value]" lines of getprop; values may span lines */
export const parseGetProp = (output: string): Map<string, string> => {
  const result = new Map<string, string>();
  let pendingKey: string | null = null;
  let pending = '';
  for (const raw of lines(output)) {
    if (pendingKey !== null) {
      if (raw.endsWith(']')) {
        result.set(pendingKey, `${pending}\n${raw.slice(0, -1)}`);
        pendingKey = null;
      } else {
        pending += `\n${raw}`;
      }
      continue;
    }
    if (!raw.startsWith('[')) continue;
    const sep = raw.indexOf(']: [');
    if (sep < 2) continue;
    const key = raw.slice(1, sep);
    const start = sep + 4;
    if (raw.endsWith(']') && raw.length > start) {
      result.set(key, raw.slice(start, -1));
    } else {
      pendingKey = key;
      pending = raw.slice(start);
    }
  }
  return result;
};

type Props = Map<string, string>;

/** First property that is set ("unknown" / "unavailable" count as not set) */
const prop = (props: Props, reason: string | null, ...keys: string[]): InfoValue<string> => {
  for (const key of keys) {
    const value = props.get(key)?.trim();
    if (value && value.toLowerCase() !== 'unknown' && value.toLowerCase() !== 'unavailable') return avail(value, `getprop:${key}`);
  }
  return missing(reason ?? 'The device did not report this property.');
};

const sysfsLong = (output: string, source: string): InfoValue<number> => {
  const text = output.trim();
  if (/permission denied/i.test(text)) return missing(SHELL_DENIED, 'PermissionDenied');
  const value = parseLong(text);
  return value !== null ? avail(value, source) : missing('This device does not expose the value.');
};

/* ---------- identity ---------- */

const MARKET_NAME_KEYS = [
  'ro.product.marketname',
  'ro.product.vendor.marketname',
  'ro.product.odm.marketname',
  'ro.config.marketing_name',
  'ro.vendor.oplus.market.name',
  'ro.oppo.market.name',
  'ro.vivo.market.name',
  'ro.product.model.name',
];

const IMEI_DENIED =
  'Android 10+ discloses the IMEI only to privileged system apps; the phone refused it to ADB. Dial *#06# on the phone to see it.';

export const isValidImei = (value: string | null | undefined): value is string => {
  if (!value || !/^\d{15}$/.test(value) || new Set(value).size === 1) return false;
  let sum = 0;
  for (let i = 0; i < 15; i++) {
    let d = value.charCodeAt(i) - 48;
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
};

/** The digits of a "service call" reply: Parcel(... '3.5.6.7.' ...) */
export const parcelString = (output: string | null | undefined): string | null => {
  if (!output || !output.trim() || !output.includes('Parcel(') || /exception|permission/i.test(output)) return null;
  const text = Array.from(output.matchAll(/'([^']*)'/g)).map((m) => m[1]).join('');
  const digits = text.replace(/\D/g, '');
  return digits.length ? digits : null;
};

/** Valid IMEIs in getprop (some phones keep them there), sorted by key, no repeats */
const propImeis = (props: Props) =>
  Array.from(new Set(Array.from(props.entries())
    .filter(([k]) => k.toLowerCase().includes('imei'))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([, v]) => v.trim())
    .filter(isValidImei)));

/** IMEI of SIM slot 1 */
export const parseImei = (props: Props, callOutput: string | null | undefined, slot0Output?: string | null): InfoValue<string> => {
  const fromCall = parcelString(callOutput);
  if (isValidImei(fromCall)) return avail(fromCall, 'service:iphonesubinfo getDeviceId');
  const slot0 = parcelString(slot0Output);
  if (isValidImei(slot0)) return avail(slot0, 'service:iphonesubinfo getDeviceIdForPhone(0)');
  const fromProps = propImeis(props);
  return fromProps.length ? avail(fromProps[0], 'getprop:*imei*') : missing(IMEI_DENIED, 'PermissionDenied');
};

/**
 * IMEI of SIM slot 2 (dual-SIM phones). The slot call is trusted only when the same call for slot 1 gave the phone's
 * first IMEI (call numbers differ between Android versions, so another call could answer with another number).
 */
export const parseImei2 = (props: Props, imei1: InfoValue<string>, slot0Output?: string | null, slot1Output?: string | null): InfoValue<string> => {
  const first = isAvail(imei1) ? imei1.value : null;
  const slot0 = parcelString(slot0Output);
  const slot1 = parcelString(slot1Output);
  if (first && slot0 === first && isValidImei(slot1) && slot1 !== first) return avail(slot1, 'service:iphonesubinfo getDeviceIdForPhone(1)');
  const second = propImeis(props).find((x) => x !== first);
  return second ? avail(second, 'getprop:*imei*') : missing('The phone has one IMEI, or did not give the second one. Dial *#06# to see it.');
};

const isRealName = (value: string | null | undefined): value is string =>
  !!value && !!value.trim() && value.trim() !== 'null' && !value.includes('Exception') && !value.trim().includes('\n');

export const parseIdentity = (props: Props, userDeviceName: string, imeiCall: string, usbSerial?: string, slot0Call?: string, slot1Call?: string) => {
  const imei = parseImei(props, imeiCall, slot0Call);
  const serial = prop(props, 'Not readable by the ADB shell user on this device (restricted since Android 10 on many builds).', 'ro.serialno', 'ro.boot.serialno');
  return {
    manufacturer: prop(props, null, 'ro.product.manufacturer', 'ro.product.vendor.manufacturer', 'ro.product.system.manufacturer'),
    brand: prop(props, null, 'ro.product.brand', 'ro.product.vendor.brand', 'ro.product.system.brand'),
    model: prop(props, null, 'ro.product.model', 'ro.product.vendor.model', 'ro.product.system.model'),
    // a marketing name from getprop ("vivo V29") is preferred: the user's own device name ("Ali's phone") says nothing about the product
    deviceName: firstAvail(
      isRealName(userDeviceName) ? avail(userDeviceName.trim(), 'settings:global/device_name') : missing<string>('The device does not expose a device name.'),
      prop(props, null, ...MARKET_NAME_KEYS),
    ),
    codename: prop(props, null, 'ro.product.device', 'ro.product.vendor.device', 'ro.build.product'),
    productName: prop(props, null, 'ro.product.name', 'ro.product.vendor.name'),
    serialNumber: isAvail(serial) || !usbSerial ? serial : avail(usbSerial, 'usb:serial number'),
    operatingSystem: avail('Android', 'adb'),
    osVersion: prop(props, null, 'ro.build.version.release_or_codename', 'ro.build.version.release'),
    buildNumber: prop(props, null, 'ro.build.display.id', 'ro.system.build.id', 'ro.build.id'),
    securityPatchLevel: prop(props, null, 'ro.build.version.security_patch', 'ro.vendor.build.security_patch'),
    imei,
    imei2: parseImei2(props, imei, slot0Call, slot1Call),
  };
};

/* ---------- software (manufacturer skin) ---------- */

export const vendorSkin = (props: Props): InfoValue<string> => {
  const get = (key: string) => props.get(key)?.trim() || null;
  const oneUi = get('ro.build.version.oneui');
  if (oneUi && /^\d+$/.test(oneUi)) {
    const code = parseInt(oneUi, 10);
    const major = Math.floor(code / 10000);
    const minor = Math.floor(code / 100) % 100;
    const text = code % 100 === 0 ? `One UI ${major}.${minor}` : `One UI ${major}.${minor}.${code % 100}`;
    return avail(text, 'getprop:ro.build.version.oneui');
  }
  const checks: [string, (v: string) => string][] = [
    ['ro.mi.os.version.name', (v) => `HyperOS ${v}`],
    ['ro.miui.ui.version.name', (v) => `MIUI ${v}`],
    ['ro.build.version.oplusrom.display', (v) => v],
    ['ro.build.version.oplusrom', (v) => `ColorOS ${v.replace(/^V+/, '')}`],
    ['ro.vivo.os.build.display.id', (v) => v],
    ['ro.vivo.os.version', (v) => `${get('ro.vivo.os.name') ?? 'Funtouch OS'} ${v}`],
    ['ro.build.version.emui', (v) => v],
    ['ro.build.version.magic', (v) => v],
    ['ro.oxygen.version', (v) => `OxygenOS ${v}`],
    ['ro.build.version.realmeui', (v) => `realme UI ${v}`],
  ];
  for (const [key, text] of checks) {
    const value = get(key);
    if (value) return avail(text(value), `getprop:${key}`);
  }
  return missing('No manufacturer UI version property found (stock Android or unknown skin).');
};

/* ---------- hardware ---------- */

export const parseCpuInfo = (text: string) => {
  let hardware: string | null = null;
  let modelName: string | null = null;
  let processors = 0;
  for (const line of text.split('\n')) {
    const colon = line.indexOf(':');
    if (colon <= 0) continue;
    const key = line.slice(0, colon).trim();
    const value = line.slice(colon + 1).trim();
    if (key === 'processor' && parseLong(value) !== null) processors++;
    else if (key === 'Hardware') hardware = value;
    else if (key === 'model name' && modelName === null) modelName = value;
  }
  return { hardware, modelName, processors };
};

const coresFromSysfs = (text: string) =>
  text
    .split('\n')
    .map((l) => l.trim().split(/\s+/))
    .filter((t) => t[0]?.startsWith('cpu') && parseLong(t[0].slice(3)) !== null).length;

const countFromRange = (text: string): number | null => {
  let total = 0;
  for (const range of text.trim().split(',').filter(Boolean)) {
    const bounds = range.split('-');
    if (bounds.length === 2 && parseLong(bounds[0]) !== null && parseLong(bounds[1]) !== null) total += parseLong(bounds[1])! - parseLong(bounds[0])! + 1;
    else if (parseLong(range) !== null) total++;
  }
  return total > 0 ? total : null;
};

export const parseMemInfo = (text: string): Map<string, number> => {
  const result = new Map<string, number>();
  for (const line of text.split('\n')) {
    const colon = line.indexOf(':');
    if (colon <= 0) continue;
    const kb = parseLong(line.slice(colon + 1).trim().split(' ')[0]);
    if (kb !== null) result.set(line.slice(0, colon).trim(), kb * 1024);
  }
  return result;
};

export const parseGlesRenderer = (text: string): string | null => {
  const line = text.trim();
  const start = line.indexOf('GLES:');
  if (start < 0) return null;
  const parts = line.slice(start + 5).split(',').map((p) => p.trim());
  return parts.length > 1 ? parts[1] : null;
};

export const parseHardware = (s: ShellSections, props: Props) => {
  const cpuinfo = parseCpuInfo(s.get('cpuinfo'));
  const sysfsCores = coresFromSysfs(s.get('cpus'));
  const cores = sysfsCores > 0 ? sysfsCores : countFromRange(s.get('possible')) ?? cpuinfo.processors;
  const mem = parseMemInfo(s.get('meminfo'));
  const ram = mem.get('MemTotal');
  return {
    cpuModel: firstAvail(
      missing<string>('The device did not report its SoC model.'),
      prop(props, null, 'ro.soc.model'),
      fromString(cpuinfo.hardware, 'procfs:/proc/cpuinfo Hardware'),
      fromString(cpuinfo.modelName, 'procfs:/proc/cpuinfo model name'),
    ),
    cpuCores: cores > 0 ? avail(cores, sysfsCores > 0 ? 'sysfs:/sys/devices/system/cpu' : 'procfs:/proc/cpuinfo') : missing<number>('CPU topology is not readable.'),
    chipset: prop(props, null, 'ro.board.platform', 'ro.chipname', 'ro.hardware.chipname'),
    hardwarePlatform: prop(props, null, 'ro.hardware', 'ro.boot.hardware'),
    ramTotalBytes: ram !== undefined ? avail(ram, 'procfs:/proc/meminfo MemTotal') : missing<number>('Not reported in /proc/meminfo.'),
    gpuRenderer: fromString(parseGlesRenderer(s.get('gles')), 'dumpsys:SurfaceFlinger GLES', 'SurfaceFlinger did not report the GPU renderer.'),
  };
};

/* ---------- battery ---------- */

/** "  key: value" lines of dumpsys battery */
export const parseDumpsysBattery = (text: string): Map<string, string> => {
  const result = new Map<string, string>();
  for (const line of text.replace(/\r/g, '').split('\n')) {
    const colon = line.indexOf(':');
    if (colon > 0 && line.startsWith('  ')) {
      const key = line.slice(0, colon).trim();
      if (!result.has(key)) result.set(key, line.slice(colon + 1).trim());
    }
  }
  return result;
};

const toMah = (raw: InfoValue<number>): InfoValue<number> => {
  if (!isAvail(raw)) return raw;
  const v = raw.value!;
  if (v > 100_000) return avail(Math.trunc(v / 1000), raw.source ?? '');
  if (v > 0) return avail(v, raw.source ?? '');
  return missing('The device reports 0 for this value.');
};

type Supply = { folder: string; node: string; value: number };

export const parseSupplies = (text: string): Supply[] =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .flatMap((line) => {
      const space = line.indexOf(' ');
      if (space < 0) return [];
      const path = line.slice(0, space);
      const value = parseLong(line.slice(space + 1).trim());
      const slash = path.indexOf('/');
      return slash > 0 && value !== null ? [{ folder: path.slice(0, slash), node: path.slice(slash + 1), value }] : [];
    });

export const parseHal = (text: string): Map<string, number> => {
  const result = new Map<string, number>();
  for (const m of text.matchAll(/(\w+)[:=] ?(-?\d+)/g)) if (!result.has(m[1])) result.set(m[1], parseInt(m[2], 10));
  return result;
};

const prefer = (current: InfoValue<number>, supplies: Supply[], node: string, hal: Map<string, number>, halKey: string) => {
  if (isAvail(current)) return current;
  // a vendor fuel gauge folder that has both values (so the two numbers belong together)
  const folders = Array.from(new Set(supplies.filter((x) => x.folder !== 'battery' && x.value > 0).map((x) => x.folder)));
  const complete = folders.find((f) => supplies.some((x) => x.folder === f && x.node === 'charge_full' && x.value > 0) && supplies.some((x) => x.folder === f && x.node === 'charge_full_design' && x.value > 0));
  const hit = complete ? supplies.find((x) => x.folder === complete && x.node === node && x.value > 0) : undefined;
  if (hit) return toMah(avail(hit.value, `sysfs:power_supply/${hit.folder}/${node}`));
  const uah = hal.get(halKey);
  return uah && uah > 0 ? toMah(avail(uah, `dumpsys:health HAL ${halKey}`)) : current;
};

const HEALTH: Record<string, string> = { '1': 'Unknown', '2': 'Good', '3': 'Overheat', '4': 'Dead', '5': 'Over voltage', '6': 'Unspecified failure', '7': 'Cold' };

export const parseBattery = (s: ShellSections) => {
  const values = parseDumpsysBattery(s.get('battery'));
  const source = 'dumpsys:battery';
  const level = parseLong(values.get('level'));
  const scale = parseLong(values.get('scale')) ?? 100;
  let design = toMah(sysfsLong(s.get('design'), 'sysfs:power_supply/battery/charge_full_design'));
  let full = toMah(sysfsLong(s.get('full'), 'sysfs:power_supply/battery/charge_full'));
  let cycles = sysfsLong(s.get('cycles'), 'sysfs:power_supply/battery/cycle_count');
  const dumpCycles = parseLong(values.get('cycle count') ?? values.get('Cycle count'));
  if (!isAvail(cycles) && dumpCycles !== null) cycles = avail(dumpCycles, source);
  const supplies = parseSupplies(s.get('supplies'));
  const hal = parseHal(s.get('hal'));
  design = prefer(design, supplies, 'charge_full_design', hal, 'batteryFullChargeDesignCapacityUah');
  full = prefer(full, supplies, 'charge_full', hal, 'batteryFullChargeUah');
  if (!isAvail(cycles)) {
    const sc = supplies.find((x) => x.node === 'cycle_count' && x.value > 0);
    const hc = hal.get('batteryCycleCount');
    if (sc) cycles = avail(sc.value, `sysfs:power_supply/${sc.folder}/cycle_count`);
    else if (hc && hc > 0) cycles = avail(hc, 'dumpsys:health HAL batteryCycleCount');
  }

  let capacityHealth: InfoValue<number>;
  const soh = hal.get('batteryStateOfHealth');
  if (isAvail(design) && isAvail(full) && design.value! > 0 && full.value! > 0) {
    capacityHealth = avail(round((full.value! * 100) / design.value!, 1), 'derived:charge_full / charge_full_design');
  } else if (soh && soh > 0 && soh <= 100) {
    capacityHealth = avail(soh, 'dumpsys:health HAL batteryStateOfHealth');
  } else {
    capacityHealth = missing('This phone hides its battery design capacity from ADB, so the health percentage cannot be calculated.', isAvail(design) ? full.status : design.status);
  }

  // what Android has measured, when the phone hides its fuel gauge
  if (!isAvail(full)) {
    const learned = /Max learned battery capacity: (\d+)/.exec(s.get('stats'));
    const raw = learned ? parseInt(learned[1], 10) : 0;
    if (raw > 0) full = avail(raw > 100_000 ? Math.trunc(raw / 1000) : raw, 'estimated:batterystats max learned battery capacity');
  }

  const health = values.get('health');
  return {
    levelPercent: level !== null && scale > 0 ? avail(Math.round((level * 100) / scale), source) : missing<number>('Battery level not reported.'),
    health: health ? avail(HEALTH[health] ?? health, source) : missing<string>('Battery health not reported.'),
    designCapacityMah: design,
    fullChargeCapacityMah: full,
    capacityHealthPercent: capacityHealth,
    cycleCount: cycles,
  };
};

/* ---------- storage ---------- */

export const parseDfDataTotal = (text: string): number | null => {
  for (const line of text.split('\n')) {
    const t = line.trim().split(/\s+/);
    if (t.length < 6 || t[0] === 'Filesystem') continue;
    const total = parseLong(t[1]);
    if (total === null || parseLong(t[2]) === null || parseLong(t[3]) === null) continue;
    if (t.slice(5).join(' ') === '/data') return total * 1024;
  }
  return null;
};

/** Size of the phone's flash chip: the non-removable UFS (sd*) disks, else the eMMC (not the SD card) */
export const physicalBytes = (blocks: string): number | null => {
  const rows = blocks
    .split('\n')
    .map((l) => l.trim().split(/\s+/))
    .filter((t) => t.length >= 2 && (parseLong(t[1]) ?? 0) > 0);
  const ufs = rows.filter((t) => t[0].startsWith('sd') && (t.length < 3 || t[2] !== '1'));
  const mmc = rows.filter((t) => t[0].startsWith('mmcblk') && !(t.length >= 4 && t[3] === 'SD'));
  const total = (ufs.length ? ufs : mmc).reduce((sum, t) => sum + parseLong(t[1])! * 512, 0);
  return total > 0 ? total : null;
};

export const parseStorage = (s: ShellSections) => {
  const data = parseDfDataTotal(s.get('df'));
  const physical = physicalBytes(s.get('blocks'));
  return {
    internalTotalBytes: data !== null ? avail(data, 'shell:df -k /data') : missing<number>('/data is not listed by df on this device.'),
    physicalStorageBytes:
      physical !== null ? avail(physical, 'sysfs:/sys/block (sum of non-removable block devices)') : missing<number>('Block device sizes are not readable by the shell user.'),
  };
};

/* ---------- display ---------- */

export const parseDisplay = (s: ShellSections) => {
  const wm = s.get('wm');
  const display = s.get('display').split('\n').find((l) => l.includes('DisplayDeviceInfo')) ?? '';
  const size = /Physical size:\s*(\d+)x(\d+)/.exec(wm);
  const dpi = /density (\d+), ([\d.]+) x ([\d.]+) dpi/.exec(display);
  const width = size ? parseInt(size[1], 10) : null;
  const height = size ? parseInt(size[2], 10) : null;
  const xdpi = dpi ? parseDouble(dpi[2]) : null;
  const ydpi = dpi ? parseDouble(dpi[3]) : null;
  const modes = Array.from(display.matchAll(/\{id=(\d+), width=(\d+), height=(\d+), fps=([\d.]+)/g)).map((m) => ({ id: m[1], fps: parseDouble(m[4]) }));
  const rates = Array.from(new Set(modes.filter((m) => m.fps !== null).map((m) => round(m.fps!, 1)))).sort((a, b) => a - b);

  let current: number | null = null;
  const render = /renderFrameRate ([\d.]+)/.exec(display);
  const modeId = /\bmodeId (\d+)/.exec(display);
  if (render && parseDouble(render[1]) !== null) current = round(parseDouble(render[1])!, 1);
  else if (modeId && modes.find((m) => m.id === modeId[1])?.fps) current = round(modes.find((m) => m.id === modeId[1])!.fps!, 1);
  else if (modes.length === 1 && modes[0].fps !== null) current = round(modes[0].fps, 1);

  const diagonal =
    width && height && xdpi && xdpi > 0 && ydpi && ydpi > 0 ? round(Math.sqrt((width / xdpi) ** 2 + (height / ydpi) ** 2), 2) : null;
  const notReported = 'The device did not report this value.';
  return {
    resolution: width !== null && height !== null ? avail(`${width}x${height}`, 'shell:wm size') : missing<string>(notReported),
    diagonalInches: diagonal !== null ? avail(diagonal, 'derived:resolution / physical dpi') : missing<number>('Physical DPI is not reported, so the size cannot be computed.'),
    refreshRateHz: current !== null ? avail(current, 'dumpsys:display DisplayDeviceInfo') : missing<number>(notReported),
    supportedRefreshRatesHz: rates.length ? avail(rates, 'dumpsys:display supportedModes') : missing<number[]>(notReported),
  };
};

/* ---------- cameras ---------- */

const CAMERA_SOURCE = 'dumpsys:media.camera';

/** Static characteristics of each camera: tag -> values */
export const parseCameraSections = (text: string): { id: string; tags: Map<string, string[]> }[] => {
  const result: { id: string; tags: Map<string, string[]> }[] = [];
  let tags: Map<string, string[]> | null = null;
  let values: string[] | null = null;
  const addTokens = (t: string, into: string[]) => {
    const open = t.indexOf('[');
    if (open < 0) return;
    const close = t.lastIndexOf(']');
    const inner = close > open ? t.slice(open + 1, close) : t.slice(open + 1);
    into.push(...inner.split(/[ \t]+/).filter(Boolean));
  };
  for (const raw of lines(text)) {
    const header = /^\s*==\s*Camera (?:HAL )?device (\S+?)(?: \(v[\d.]+\))? static information:\s*==/.exec(raw);
    if (header) {
      const id = header[1].slice(header[1].lastIndexOf('/') + 1);
      tags = new Map();
      values = null;
      if (!result.some((r) => r.id === id)) result.push({ id, tags });
      continue;
    }
    if (!tags) continue;
    if (/^\s*==\s*/.test(raw)) {
      tags = null; // the next (dynamic / other) block
      continue;
    }
    const tag = /^\s*(android\.[A-Za-z0-9_.]+)\s+\([0-9a-fA-F]+\):\s+\w+\[\d+\]/.exec(raw);
    if (tag) {
      values = [];
      tags.set(tag[1], values);
      addTokens(raw.slice(tag.index + tag[0].length), values);
      continue;
    }
    if (values && raw.trimStart().startsWith('[')) addTokens(raw, values);
    else values = null;
  }
  return result;
};

export const parseCamera = (s: ShellSections) => {
  const text = s.get('camera');
  if (/permission denial/i.test(text)) return { cameras: [] };
  const cameras = parseCameraSections(text).map(({ tags }) => {
    const get = (tag: string) => (tags.get(tag)?.length ? tags.get(tag)! : null);
    const f = get('android.lens.facing')?.[0];
    const facing = f === 'BACK' || f === '1' ? 'Back' : f === 'FRONT' || f === '0' ? 'Front' : f === 'EXTERNAL' || f === '2' ? 'External' : f ?? null;
    const pixels = (get('android.sensor.info.pixelArraySize') ?? []).map(parseDouble).filter((x): x is number => x !== null);
    const missingText = "Not reported in this camera's characteristics.";
    return {
      facing: facing ? avail(facing, CAMERA_SOURCE) : missing<string>(missingText),
      megapixels: pixels.length >= 2 ? avail(round((pixels[0] * pixels[1]) / 1_000_000, 1), `${CAMERA_SOURCE} sensor.info.pixelArraySize`) : missing<number>(missingText),
    };
  });
  return { cameras };
};

/* ---------- network ---------- */

const listProp = (props: Props, key: string, reason: string): InfoValue<string[]> => {
  const raw = props.get(key);
  return raw && raw.trim() ? avail(raw.split(',').map((x) => x.trim()), `getprop:${key} (one entry per SIM slot)`) : missing(reason);
};

export const parseNetwork = (props: Props) => {
  const operators = (props.get('gsm.sim.operator.alpha') ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  return {
    simStatus: listProp(props, 'gsm.sim.state', 'SIM state not reported.'),
    networkType: listProp(props, 'gsm.network.type', 'Mobile network type not reported.'),
    simOperator: operators.length ? avail(Array.from(new Set(operators)).join(', '), 'getprop:gsm.sim.operator.alpha') : missing<string>('No SIM operator reported.'),
  };
};

/* ---------- everything ---------- */

const section = <T,>(name: string, data: T) => ({ section: name, status: 'Available' as Availability, data });

/** The whole reading, in the same shape the POS mapping (readingFromDevice) expects */
export const parsePhoneOutput = (output: string, deviceId: string, usbSerial?: string): UsbDeviceDetails => {
  const s = ShellSections.parse(output);
  const props = parseGetProp(s.get('props'));
  const identity = parseIdentity(props, s.get('devicename'), s.get('imei'), usbSerial, s.get('imeislot0'), s.get('imeislot1'));
  return {
    deviceId,
    platform: 'Android',
    isAuthorized: true,
    authorizationStatus: 'Authorized',
    authorizationHint: null,
    identity,
    hardware: section('hardware', parseHardware(s, props)),
    software: section('software', {
      operatingSystem: identity.operatingSystem,
      osVersion: identity.osVersion,
      vendorSkin: vendorSkin(props),
      buildNumber: identity.buildNumber,
      securityPatchLevel: identity.securityPatchLevel,
    }),
    battery: section('battery', parseBattery(s)),
    storage: section('storage', parseStorage(s)),
    network: section('network', parseNetwork(props)),
    display: section('display', parseDisplay(s)),
    camera: section('camera', parseCamera(s)),
  };
};
