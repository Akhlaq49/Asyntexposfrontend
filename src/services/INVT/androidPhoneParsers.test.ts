import { describe, expect, it } from 'vitest';
import {
  PHONE_SCRIPT,
  SECTION_MARKER,
  isValidImei,
  parcelString,
  parseCameraSections,
  parseGetProp,
  parseImei,
  parseImei2,
  parsePhoneOutput,
  physicalBytes,
  vendorSkin,
} from './androidPhoneParsers';
import { readingFromDevice } from './usbDeviceService';

const part = (name: string, text: string) => `${SECTION_MARKER}${name}\n${text}\n`;

/** What a Samsung Galaxy A54 (5G, 8/256) prints for PHONE_SCRIPT, trimmed */
const SAMPLE = [
  part(
    'props',
    [
      '[ro.product.manufacturer]: [samsung]',
      '[ro.product.brand]: [samsung]',
      '[ro.product.model]: [SM-A546E]',
      '[ro.product.marketname]: [Galaxy A54 5G]',
      '[ro.product.device]: [a54x]',
      '[ro.product.name]: [a54xnsxx]',
      '[ro.serialno]: [R5CW1234ABC]',
      '[ro.build.version.release_or_codename]: [14]',
      '[ro.build.display.id]: [UP1A.231005.007.A546EXXS5BXB1]',
      '[ro.build.version.security_patch]: [2024-02-01]',
      '[ro.build.version.oneui]: [60100]',
      '[ro.board.platform]: [s5e8835]',
      '[ro.soc.model]: [Exynos 1380]',
      '[ro.hardware]: [s5e8835]',
      '[gsm.sim.state]: [READY,ABSENT]',
      '[gsm.network.type]: [NR_SA,Unknown]',
      '[gsm.sim.operator.alpha]: [Jazz,]',
      '[ro.build.description]: [line one',
      'line two]',
    ].join('\n'),
  ),
  part('devicename', "Ali's A54"),
  part('imei', 'Result: Parcel(\n  0x00000000: 00000000 0000000f 00350033 00340030 \'....3.5.4.0\'\n  0x00000010: 00350031 00300031 00380033 00340037 \'1.5.1.0.3.8.7.4\'\n  0x00000020: 00330035 00000033                   \'5.3.3...        \')'),
  part('cpuinfo', 'processor\t: 0\nCPU implementer\t: 0x41\nprocessor\t: 1\nHardware\t: Samsung s5e8835'),
  part('possible', '0-7'),
  part('cpus', ['cpu0 2000000 400000', 'cpu1 2000000 400000', 'cpu2 2000000 400000', 'cpu3 2000000 400000', 'cpu4 2400000 600000', 'cpu5 2400000 600000', 'cpu6 2400000 600000', 'cpu7 2400000 600000'].join('\n')),
  part('meminfo', 'MemTotal:        7631452 kB\nMemFree:          301234 kB'),
  part('gles', 'GLES: ARM, Mali-G68, OpenGL ES 3.2 v1.r38p1'),
  part('battery', 'Current Battery Service state:\n  AC powered: false\n  USB powered: true\n  status: 2\n  health: 2\n  level: 87\n  scale: 100'),
  part('design', 'cat: /sys/class/power_supply/battery/charge_full_design: No such file or directory'),
  part('full', 'cat: /sys/class/power_supply/battery/charge_full: No such file or directory'),
  part('cycles', 'cat: /sys/class/power_supply/battery/cycle_count: Permission denied'),
  part('supplies', 'battery/cycle_count 123\nsec-fuelgauge/charge_full 4800000\nsec-fuelgauge/charge_full_design 5000000'),
  part('hal', ''),
  part('stats', ''),
  part('df', 'Filesystem      1K-blocks     Used Available Use% Mounted on\n/dev/block/dm-48 231000000 50000000 181000000  22% /data'),
  part('blocks', 'sda 499744768 0 0\nsdb 8192 0 0\nmmcblk0 62333952 1 SD'),
  part('wm', 'Physical size: 1080x2340\nPhysical density: 450'),
  part(
    'display',
    '  DisplayDeviceInfo{"Built-in Screen": uniqueId="local:1", 1080 x 2340, modeId 2, renderFrameRate 120.0, defaultModeId 1, supportedModes [{id=1, width=1080, height=2340, fps=60.000004, alternativeRefreshRates=[]}, {id=2, width=1080, height=2340, fps=120.00001, alternativeRefreshRates=[]}], density 450, 403.411 x 403.041 dpi}',
  ),
  part(
    'camera',
    [
      'Number of camera devices: 2',
      '== Camera HAL device device@1.1/internal/0 (v3.7) static information: ==',
      '      android.lens.facing (80005): byte[1]',
      '        [BACK ]',
      '      android.sensor.info.pixelArraySize (f0006): int32[2]',
      '        [8160 6120 ]',
      '== Camera HAL device device@1.1/internal/0 (v3.7) dynamic information: ==',
      '      android.lens.facing (80005): byte[1]',
      '        [FRONT ]',
      '== Camera HAL device device@1.1/internal/1 (v3.7) static information: ==',
      '      android.lens.facing (80005): byte[1]',
      '        [FRONT ]',
      '      android.sensor.info.pixelArraySize (f0006): int32[2]',
      '        [6528 4896 ]',
    ].join('\n'),
  ),
].join('');

describe('androidPhoneParsers', () => {
  it('builds one read-only script with a marker per part', () => {
    expect(PHONE_SCRIPT.startsWith(`echo '${SECTION_MARKER}props'; getprop;`)).toBe(true);
    expect(PHONE_SCRIPT).toContain(`echo '${SECTION_MARKER}camera'; dumpsys media.camera 2>&1`);
    expect(PHONE_SCRIPT).not.toMatch(/\b(rm|reboot|setprop|pm (install|uninstall)|settings put)\b/);
  });

  it('parses getprop, including values over several lines', () => {
    const props = parseGetProp('[a.b]: [1]\n[c.d]: [x\ny]\nnoise\n[e]: []');
    expect(props.get('a.b')).toBe('1');
    expect(props.get('c.d')).toBe('x\ny');
  });

  it('reads the IMEI from the service call reply and checks it', () => {
    expect(isValidImei('490154203237518')).toBe(true);
    expect(isValidImei('490154203237519')).toBe(false);
    expect(isValidImei('111111111111111')).toBe(false);
    expect(parcelString("Result: Parcel(00000000 '....3.5.4.')")).toBe('354');
    expect(parcelString('Result: Parcel(ffffffff  "SecurityException: Permission denial")')).toBeNull();
  });

  it('names the manufacturer skin', () => {
    expect(vendorSkin(new Map([['ro.build.version.oneui', '60100']])).value).toBe('One UI 6.1');
    expect(vendorSkin(new Map([['ro.build.version.oplusrom', 'V14.0']])).value).toBe('ColorOS 14.0');
    expect(vendorSkin(new Map()).status).toBe('NotAvailable');
  });

  it('sums the flash chips and ignores the SD card', () => {
    expect(physicalBytes('sda 499744768 0 0\nsdb 8192 0 0\nmmcblk0 62333952 1 SD')).toBe((499744768 + 8192) * 512);
    expect(physicalBytes('mmcblk0 122142720 0 MMC\nmmcblk1 62333952 1 SD')).toBe(122142720 * 512);
    expect(physicalBytes('')).toBeNull();
  });

  it('keeps only the static block of each camera', () => {
    const cams = parseCameraSections(SAMPLE.split(`${SECTION_MARKER}camera\n`)[1]);
    expect(cams.map((c) => [c.id, c.tags.get('android.lens.facing')?.[0]])).toEqual([
      ['0', 'BACK'],
      ['1', 'FRONT'],
    ]);
  });

  it('turns a whole phone output into the POS reading', () => {
    const details = parsePhoneOutput(SAMPLE, 'R5CW1234ABC', 'R5CW1234ABC');
    const r = readingFromDevice(details);
    expect(r.platform).toBe('Android');
    expect(r.serialNumber).toBe('R5CW1234ABC');
    expect(r.imei).toBe('354015103874533');
    expect(r.specs).toMatchObject({
      productName: 'Samsung Galaxy A54 5G 8GB/256GB',
      brand: 'Samsung',
      model: 'SM-A546E',
      ramGb: 8,
      storageGb: 256,
      chipset: 's5e8835',
      cpuCores: 8,
      operatingSystem: 'Android 14 (One UI 6.1)',
      displayResolution: '1080x2340',
      refreshRateHz: 120,
      rearCamera: '50 MP',
      frontCamera: '32 MP',
      batteryCapacityMah: 5000,
      network: '5G, Dual SIM',
    });
    expect(r.specs.displaySize).toBe('6.39 inches');
    expect(r.batteryHealthPercent).toBe(96);
    expect(r.batteryCycleCount).toBe(123);
    expect(r.batteryLevelPercent).toBe(87);
    expect(r.securityPatch).toBe('2024-02-01');
    expect(r.missing).toEqual([]);
  });

  it('falls back to the USB serial and reports what could not be read', () => {
    const r = readingFromDevice(parsePhoneOutput(part('props', '[ro.product.brand]: [vivo]'), 'USB123', 'USB123'));
    expect(r.serialNumber).toBe('USB123');
    expect(r.imei).toBe('');
    expect(r.missing).toEqual(['IMEI', 'Model', 'RAM', 'Storage']);
  });

  describe('second IMEI (dual SIM)', () => {
    // a "service call" reply holding a 15-digit string, as Android prints it
    const reply = (digits: string) => {
      const chars = digits.split('').join('.') + '.';
      return `Result: Parcel(\n0x00000000: 00000000 0000000f 00000000 00000000 '........${chars}')`;
    };
    const FAILED = "Result: Parcel(\n0x00000000: fffffffe 0000002f 00610050 00630072 '..../...P.a.r.c.')";
    const IMEI1 = '490154203237518';
    const IMEI2 = '356938035643809';
    const none = new Map<string, string>();

    it('reads slot 2 when the slot call gives the first IMEI for slot 1', () => {
      const first = parseImei(none, reply(IMEI1), reply(IMEI1));
      expect(first.value).toBe(IMEI1);
      expect(parseImei2(none, first, reply(IMEI1), reply(IMEI2)).value).toBe(IMEI2);
    });

    it('does not trust the slot call when it answers slot 1 with something else', () => {
      const first = parseImei(none, reply(IMEI1));
      expect(parseImei2(none, first, reply(IMEI2), reply(IMEI2)).status).not.toBe('Available');
      expect(parseImei2(none, first, FAILED, FAILED).status).not.toBe('Available');
    });

    it('a single-SIM phone (same number in both slots) has no second IMEI', () => {
      const first = parseImei(none, reply(IMEI1), reply(IMEI1));
      expect(parseImei2(none, first, reply(IMEI1), reply(IMEI1)).status).not.toBe('Available');
    });

    it('uses the slot call for the first IMEI when the old call is refused', () => {
      expect(parseImei(none, FAILED, reply(IMEI1)).value).toBe(IMEI1);
    });

    it('splits two IMEIs kept in getprop into IMEI 1 and IMEI 2', () => {
      const props = new Map([['ro.ril.oem.imei1', IMEI1], ['ro.ril.oem.imei2', IMEI2]]);
      const first = parseImei(props, FAILED);
      expect(first.value).toBe(IMEI1);
      expect(parseImei2(props, first).value).toBe(IMEI2);
    });

    it('fills IMEI 2 in the POS reading', () => {
      const out = [part('props', '[ro.product.model]: [V2310]'), part('imei', reply(IMEI1)), part('imeislot0', reply(IMEI1)), part('imeislot1', reply(IMEI2))].join('');
      const r = readingFromDevice(parsePhoneOutput(out, 'USB1', 'USB1'));
      expect(r.imei).toBe(IMEI1);
      expect(r.imei2).toBe(IMEI2);
    });
  });
});

