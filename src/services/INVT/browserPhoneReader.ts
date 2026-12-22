/**
 * Reads an Android phone plugged into this computer straight from the browser (WebUSB + the ADB protocol),
 * so the deployed POS needs nothing installed on the shop computer.
 *
 * Needs: Chrome or Edge, the POS opened over https (or localhost), USB debugging turned on in the phone's
 * Developer options, and the user tapping "Allow" on the phone the first time. Only read-only commands are run.
 */
import { PHONE_SCRIPT, parsePhoneOutput } from './androidPhoneParsers';
import { readingFromDevice, type MobileReading } from './usbDeviceService';

export type PhoneReadStep = 'choosing' | 'connecting' | 'allowOnPhone' | 'reading';

export type PhoneReadErrorKind = 'unsupported' | 'cancelled' | 'busy' | 'accessDenied' | 'notAllowed' | 'disconnected' | 'other';

export class PhoneReadError extends Error {
  constructor(message: string, public readonly kind: PhoneReadErrorKind) {
    super(message);
  }
}

/** Why this browser can't read phones, or null when it can */
export const webUsbProblem = (): string | null => {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return 'Phones can only be read in a browser.';
  if (!window.isSecureContext) return 'Open the POS over https:// to read phones by USB (browsers only allow USB on secure pages).';
  if (!('usb' in navigator)) return 'This browser cannot use USB devices. Open the POS in Google Chrome or Microsoft Edge on the computer.';
  return null;
};

const ALLOW_TIMEOUT_MS = 90_000;
const READ_TIMEOUT_MS = 60_000;

const withTimeout = <T,>(promise: Promise<T>, ms: number, error: () => PhoneReadError) =>
  new Promise<T>((resolve, reject) => {
    const t = window.setTimeout(() => reject(error()), ms);
    promise.then(
      (v) => {
        window.clearTimeout(t);
        resolve(v);
      },
      (e) => {
        window.clearTimeout(t);
        reject(e);
      },
    );
  });

const errorName = (e: unknown) => (e && typeof e === 'object' && 'name' in e ? String((e as { name: unknown }).name) : '');

/**
 * Reads the phone. The first time (or with chooseAgain) the browser asks which USB device to use;
 * after that a single connected phone the browser already knows is read straight away.
 */
export async function readPhoneOverUsb(onStep: (step: PhoneReadStep) => void, chooseAgain = false): Promise<MobileReading> {
  const problem = webUsbProblem();
  if (problem) throw new PhoneReadError(problem, 'unsupported');

  const [{ AdbDaemonWebUsbDeviceManager, AdbDaemonWebUsbDevice }, { Adb, AdbDaemonTransport }, credentials] = await Promise.all([
    import('@yume-chan/adb-daemon-webusb'),
    import('@yume-chan/adb'),
    import('@yume-chan/adb-credential-web'),
  ]);
  const manager = AdbDaemonWebUsbDeviceManager.BROWSER;
  if (!manager) throw new PhoneReadError('This browser cannot use USB devices. Use Google Chrome or Microsoft Edge.', 'unsupported');

  onStep('choosing');
  const known = chooseAgain ? [] : await manager.getDevices();
  const device = known.length === 1 ? known[0] : await manager.requestDevice();
  if (!device) {
    throw new PhoneReadError(
      'No phone was chosen. If the phone is not in the list, unlock it and turn on USB debugging (Settings > Developer options), then try again.',
      'cancelled',
    );
  }

  onStep('connecting');
  let connection;
  try {
    connection = await device.connect();
  } catch (e) {
    if (e instanceof AdbDaemonWebUsbDevice.DeviceBusyError) {
      throw new PhoneReadError(
        'Another program is using the phone (ADB, a phone manager or another browser tab with the POS). Close it, unplug and re-plug the phone, then try again.',
        'busy',
      );
    }
    if (errorName(e) === 'SecurityError' || errorName(e) === 'NetworkError') {
      throw new PhoneReadError(
        'Windows did not let the browser open the phone. Unplug and re-plug it; if this keeps happening, install the phone maker\'s or Google\'s "USB driver" (WinUSB) once on this computer.',
        'accessDenied',
      );
    }
    throw new PhoneReadError(`The phone could not be opened: ${e instanceof Error ? e.message : String(e)}`, 'other');
  }

  onStep('allowOnPhone');
  const store = new credentials.default('Asyntex POS');
  let transport;
  try {
    transport = await withTimeout(
      AdbDaemonTransport.authenticate({ serial: device.serial, connection, credentialStore: store }),
      ALLOW_TIMEOUT_MS,
      () => new PhoneReadError('The phone did not allow the connection. Unlock it, tap "Allow" (tick "Always allow from this computer"), then try again.', 'notAllowed'),
    );
  } catch (e) {
    await connection.writable.close().catch(() => undefined);
    if (e instanceof PhoneReadError) throw e;
    throw new PhoneReadError(`The phone refused the connection: ${e instanceof Error ? e.message : String(e)}`, 'notAllowed');
  }

  const adb = new Adb(transport);
  try {
    onStep('reading');
    const output = await withTimeout(
      adb.subprocess.noneProtocol.spawnWaitText([PHONE_SCRIPT]),
      READ_TIMEOUT_MS,
      () => new PhoneReadError('Reading the phone took too long. Check the cable and try again.', 'disconnected'),
    );
    if (!output.includes('@@UMDI:props')) throw new PhoneReadError('The phone did not answer. Check the cable and try again.', 'disconnected');
    return readingFromDevice(parsePhoneOutput(output, device.serial, device.serial));
  } catch (e) {
    if (e instanceof PhoneReadError) throw e;
    throw new PhoneReadError('The phone was disconnected while it was being read. Plug it in again and retry.', 'disconnected');
  } finally {
    // free the phone for the next read (or for other programs)
    await adb.close().catch(() => undefined);
  }
}
