import React, { useCallback, useEffect, useRef, useState } from 'react';
import { PhoneReadError, readPhoneOverUsb, webUsbProblem, type PhoneReadStep } from '../../services/INVT/browserPhoneReader';
import {
  ALLOW_LOCAL_ACCESS_TEXT,
  DEFAULT_READER_URL,
  LATEST_READER_VERSION,
  READER_SETUP_URL,
  ReaderError,
  getReaderSettings,
  blockedText,
  isMacComputer,
  isOlderVersion,
  listIphones,
  localAccessBlocked,
  macInstallCommand,
  pairReader,
  readIphone,
  readerConfigured,
  readerVersion,
  saveReaderSettings,
  type ReaderDevice,
} from '../../services/INVT/iphoneReaderService';
import type { MobileReading } from '../../services/INVT/usbDeviceService';

interface Props {
  /** Called with everything read from the phone */
  onRead: (reading: MobileReading) => void;
  /** Phones already read on this screen (by USB serial / UDID): shown as "added" */
  readIds?: string[];
  /** Button text */
  actionLabel?: string;
  compact?: boolean;
}

type Step = PhoneReadStep | 'trustOnIphone' | 'readingIphone';

const STEP_TEXT: Record<Step, string> = {
  choosing: 'Pick the phone in the browser window...',
  connecting: 'Connecting to the phone...',
  allowOnPhone: 'Unlock the phone and tap "Allow" on "Allow USB debugging?"',
  reading: 'Reading the phone...',
  readingIphone: 'Reading the iPhone...',
  trustOnIphone: 'Unlock the iPhone, tap "Trust" and enter the passcode...',
};

type ReaderState = { status: 'off' } | { status: 'offline'; message: string } | { status: 'ready'; iphones: ReaderDevice[]; toolsProblem: string | null; outdated?: string };

const iphoneName = (d: ReaderDevice) => d.model?.value || d.deviceName?.value || 'iPhone';

/** How long the page keeps looking for the reader after "Install iPhone reader" was pressed */
const INSTALL_WAIT_MS = 15 * 60_000;
/** After this long without the reader answering, the install box also says how to unblock the browser */
const SLOW_INSTALL_MS = 45_000;
/** How often the page looks for an installed reader while this browser is not connected to one */
const AUTO_CONNECT_MS = 5000;

/**
 * Reads the phone plugged into this computer by USB.
 * Android: in the browser itself (WebUSB), nothing installed. iPhone: through the Asyntex Phone Reader
 * installed on this computer (browsers can't talk to iPhones). The one button picks the right way by itself.
 */
const ConnectedPhonePanel: React.FC<Props> = ({ onRead, readIds = [], actionLabel = 'Read phone', compact = false }) => {
  const [step, setStep] = useState<Step | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<{ id: string; name: string } | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [reader, setReader] = useState<ReaderState>({ status: readerConfigured() ? 'offline' : 'off', message: '' } as ReaderState);
  const [settings, setSettings] = useState(getReaderSettings());
  const [showAdvanced, setShowAdvanced] = useState(false);
  /** waiting for the downloaded Setup to finish: the page pairs with the reader by itself */
  const [installing, setInstalling] = useState(false);
  const [pairMessage, setPairMessage] = useState<string | null>(null);
  /** the Setup takes long or is done, but the page still can't reach the reader */
  const [slowInstall, setSlowInstall] = useState(false);
  const busy = useRef(false);
  const versionChecked = useRef<string | null>(null);
  const androidProblem = webUsbProblem();
  /** On a Mac the reader is installed with a Terminal command instead of Setup.exe */
  const onMac = isMacComputer();
  const macCommand = onMac ? macInstallCommand() : '';
  const [copied, setCopied] = useState(false);
  const copyMacCommand = async () => {
    try {
      await navigator.clipboard.writeText(macCommand);
      setCopied(true);
    } catch {
      setCopied(false); // the command is shown below to copy by hand
    }
  };

  const checkReader = useCallback(async (): Promise<ReaderDevice[]> => {
    if (!readerConfigured()) {
      setReader({ status: 'off' });
      return [];
    }
    try {
      const { devices, toolsProblem } = await listIphones();
      // an old reader still works, but misses newer details (the second IMEI): offer the update
      // asked again until it is up to date: the reader is replaced while this page is open when the update is run
      const known = versionChecked.current;
      if (known === null || isOlderVersion(known, LATEST_READER_VERSION)) versionChecked.current = (await readerVersion()) ?? known ?? '';
      const v = versionChecked.current;
      setReader({ status: 'ready', iphones: devices, toolsProblem, outdated: v && isOlderVersion(v, LATEST_READER_VERSION) ? v : undefined });
      return devices;
    } catch (e) {
      setReader({ status: 'offline', message: e instanceof ReaderError ? e.message : 'The iPhone reader could not be reached.' });
      return [];
    }
  }, []);

  // only when the reader is set up on this computer: show iPhones as they are plugged in
  useEffect(() => {
    if (!readerConfigured()) {
      setReader({ status: 'off' });
      return;
    }
    checkReader();
    const t = window.setInterval(() => {
      if (!busy.current) checkReader();
    }, 4000);
    return () => window.clearInterval(t);
  }, [checkReader, settings]);

  // after the Setup was downloaded: look for the reader every 3 s and pick up its key when it answers
  const tryPair = useCallback(async () => {
    try {
      if (await pairReader()) {
        setInstalling(false);
        setPairMessage(null);
        setSettings(getReaderSettings());
        return true;
      }
      // no answer: when the browser blocks this website, waiting won't help, so say how to allow it
      if (await localAccessBlocked()) {
        setInstalling(false);
        setPairMessage(blockedText());
      }
    } catch (e) {
      setPairMessage(e instanceof ReaderError ? e.message : 'The iPhone reader could not be connected.');
    }
    return false;
  }, []);

  // not set up in this browser yet: look for a reader already installed on this computer and connect to it by itself,
  // so nobody has to press "Connect" (installed earlier, from another browser, or before this page was opened)
  useEffect(() => {
    if (installing || reader.status !== 'off') return;
    const look = () => {
      if (!busy.current) tryPair();
    };
    look();
    const t = window.setInterval(look, AUTO_CONNECT_MS);
    return () => window.clearInterval(t);
  }, [installing, reader.status, tryPair]);

  useEffect(() => {
    setSlowInstall(false);
    if (!installing) return;
    const started = Date.now();
    const t = window.setInterval(() => {
      if (Date.now() - started > INSTALL_WAIT_MS) {
        setInstalling(false);
        setPairMessage(`The iPhone reader did not answer this page. If the Setup said it is done or already installed, ${ALLOW_LOCAL_ACCESS_TEXT}. Otherwise run the downloaded Setup again.`);
        return;
      }
      if (Date.now() - started > SLOW_INSTALL_MS) setSlowInstall(true);
      tryPair();
    }, 3000);
    return () => window.clearInterval(t);
  }, [installing, tryPair]);

  const startInstall = () => {
    setPairMessage(null);
    setInstalling(true);
    if (onMac) copyMacCommand();
  };

  const connectInstalled = async () => {
    setPairMessage(null);
    if (!(await tryPair()))
      setPairMessage((m) => m || `The iPhone reader is not answering this page. If it is installed already, ${ALLOW_LOCAL_ACCESS_TEXT}. Otherwise press "Install iPhone reader".`);
  };

  const done = (reading: MobileReading) => {
    setLast({ id: reading.deviceId, name: reading.specs.productName || reading.specs.model || 'Phone' });
    onRead(reading);
  };

  const readOneIphone = async (d: ReaderDevice) => {
    setStep('readingIphone');
    done(await readIphone(d.deviceId, () => setStep('trustOnIphone')));
  };

  const read = async (chooseAgain = false) => {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    try {
      const iphones = chooseAgain ? [] : await checkReader();
      if (iphones.length === 1) {
        await readOneIphone(iphones[0]);
      } else if (iphones.length > 1) {
        setError('More than one iPhone is plugged in: press "Read" next to the one you want.');
      } else if (androidProblem) {
        setError(androidProblem);
      } else {
        done(await readPhoneOverUsb(setStep, chooseAgain));
      }
    } catch (e) {
      if (e instanceof PhoneReadError || e instanceof ReaderError) {
        setError(
          e instanceof PhoneReadError && e.kind === 'cancelled'
            ? `${e.message} For an iPhone, press "Install iPhone reader" once on this computer.`
            : e.message,
        );
      } else {
        setError('The phone could not be read. Check the cable and try again.');
      }
    } finally {
      setStep(null);
      busy.current = false;
    }
  };

  const readChosenIphone = async (d: ReaderDevice) => {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    try {
      await readOneIphone(d);
    } catch (e) {
      setError(e instanceof ReaderError ? e.message : 'The iPhone could not be read. Check the cable and try again.');
    } finally {
      setStep(null);
      busy.current = false;
    }
  };

  const saveSettings = () => {
    saveReaderSettings(settings);
    setSettings(getReaderSettings());
  };

  const iphones = reader.status === 'ready' ? reader.iphones : [];
  const needsInstall = reader.status === 'off' || reader.status === 'offline';

  return (
    <div className={`card border ${compact ? 'mb-3' : ''}`}>
      <div className="card-header d-flex align-items-center justify-content-between">
        <h5 className="card-title mb-0 d-flex align-items-center">
          <i className="ti ti-usb text-primary me-2"></i>Read phone by USB cable
        </h5>
        <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setShowHelp((s) => !s)} title="How to connect a phone">
          <i className="ti ti-help"></i>
        </button>
      </div>
      <div className="card-body">
        <div className="d-flex align-items-center flex-wrap gap-2">
          <button type="button" className="btn btn-primary" disabled={step !== null} onClick={() => read()}>
            {step ? (
              <><span className="spinner-border spinner-border-sm me-1"></span>{step === 'allowOnPhone' || step === 'trustOnIphone' ? 'Waiting for the phone...' : 'Reading...'}</>
            ) : (
              <><i className="ti ti-device-mobile-search me-1"></i>{actionLabel}</>
            )}
          </button>
          {!androidProblem && (
            <button type="button" className="btn btn-link btn-sm" disabled={step !== null} onClick={() => read(true)} title="Pick a different Android phone in the browser window">
              Choose another Android phone
            </button>
          )}
          {last && !step && (
            <span className="small text-muted">
              Last read: <strong>{last.name}</strong> ({last.id})
              {readIds.includes(last.id) && <span className="badge bg-info ms-1">Added</span>}
            </span>
          )}
        </div>

        <div className="small mt-2 d-flex flex-wrap gap-3">
          <span className={androidProblem ? 'text-warning-emphasis' : 'text-muted'}>
            <i className="ti ti-brand-android me-1"></i>Android: {androidProblem ? 'not available in this browser' : 'ready (in this browser)'}
          </span>
          <span className={reader.status === 'ready' && !reader.toolsProblem ? 'text-muted' : 'text-warning-emphasis'}>
            <i className="ti ti-brand-apple me-1"></i>iPhone:{' '}
            {reader.status === 'off'
              ? 'reader not set up on this computer'
              : reader.status === 'offline'
                ? 'reader not running'
                : reader.toolsProblem
                  ? 'reader running, but cannot see iPhones'
                  : iphones.length
                    ? `${iphones.length} iPhone${iphones.length > 1 ? 's' : ''} connected`
                    : 'reader ready, no iPhone plugged in'}
          </span>
          {reader.status === 'ready' && reader.outdated && !installing && (
            <span className="d-flex align-items-center gap-2">
              {onMac ? (
                <button
                  type="button" className="btn btn-sm btn-outline-warning py-0" onClick={startInstall}
                  title={`This Mac has iPhone reader ${reader.outdated}. Run the install command again in Terminal to update it to ${LATEST_READER_VERSION}.`}
                >
                  <i className="ti ti-refresh me-1"></i>Update iPhone reader
                </button>
              ) : (
                <a
                  className="btn btn-sm btn-outline-warning py-0" href={READER_SETUP_URL} download
                  title={`This computer has iPhone reader ${reader.outdated}. The update (${LATEST_READER_VERSION}) also reads the second IMEI. Run the downloaded Setup and press Yes.`}
                >
                  <i className="ti ti-refresh me-1"></i>Update iPhone reader
                </a>
              )}
            </span>
          )}
          {needsInstall && !installing && (
            <span className="d-flex align-items-center gap-2">
              {onMac ? (
                <button type="button" className="btn btn-sm btn-outline-primary py-0" onClick={startInstall}>
                  <i className="ti ti-terminal-2 me-1"></i>
                  {reader.status === 'off' ? 'Install iPhone reader (Mac)' : 'Install iPhone reader again (Mac)'}
                </button>
              ) : (
                <a className="btn btn-sm btn-outline-primary py-0" href={READER_SETUP_URL} download onClick={startInstall}>
                  <i className="ti ti-download me-1"></i>
                  {reader.status === 'off' ? 'Install iPhone reader' : 'Install iPhone reader again'}
                </a>
              )}
              {reader.status === 'off' && (
                <button type="button" className="btn btn-link btn-sm p-0" onClick={connectInstalled} title="The reader is already installed on this computer">
                  Connect
                </button>
              )}
            </span>
          )}
        </div>

        {installing && (
          <div className="alert alert-info mt-2 mb-0 py-2 small">
            <div className="fw-semibold mb-1">
              <span className="spinner-border spinner-border-sm me-1"></span>Installing the iPhone reader on this computer...
            </div>
            {onMac ? (
              <ol className="mb-1 ps-3">
                <li>Open <em>Terminal</em> (press Cmd + Space, type <em>Terminal</em>, press Return).</li>
                <li>
                  Paste this command (Cmd + V) and press Return{copied ? ' (it is copied already)' : ''}:
                  <div className="d-flex align-items-center gap-2 my-1">
                    <code className="bg-white border rounded px-2 py-1 user-select-all text-break">{macCommand}</code>
                    <button type="button" className="btn btn-sm btn-outline-secondary py-0" onClick={copyMacCommand}>
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </li>
                <li>If it asks for your Mac password (only the first time, for Homebrew), type it and press Return. It installs everything by itself.</li>
                <li>If the browser asks to allow access to "devices on your local network", press <em>Allow</em>.</li>
              </ol>
            ) : (
              <ol className="mb-1 ps-3">
                <li>Open the downloaded file <em>AsyntexPhoneReader-Setup.exe</em> (in the browser's downloads).</li>
                <li>If Windows says "Windows protected your PC", click <em>More info</em> &gt; <em>Run anyway</em>.</li>
                <li>Press <em>Yes</em> when Windows asks for permission. It installs everything, Apple's iPhone driver too.</li>
                <li>If the browser asks to allow access to "devices on your local network", press <em>Allow</em>.</li>
              </ol>
            )}
            {slowInstall && (
              <div className="alert alert-warning py-2 px-2 my-2">
                <strong>Setup done (or "already installed") but still waiting?</strong> The reader is fine; the browser is
                blocking this website from it. To allow it: {ALLOW_LOCAL_ACCESS_TEXT}.
              </div>
            )}
            This page connects by itself when it is done.{' '}
            <button type="button" className="btn btn-link btn-sm p-0 align-baseline" onClick={() => setInstalling(false)}>
              Cancel
            </button>
          </div>
        )}
        {pairMessage && !installing && (
          <div className="alert alert-warning mt-2 mb-0 py-2 small">
            <i className="ti ti-brand-apple me-1"></i>
            {pairMessage}
          </div>
        )}

        {iphones.length > 1 && (
          <div className="d-flex flex-column gap-2 mt-2">
            {iphones.map((d) => (
              <div key={d.deviceId} className="border rounded p-2 d-flex align-items-center justify-content-between">
                <span>
                  <i className="ti ti-brand-apple me-1"></i>
                  {iphoneName(d)} {!d.isAuthorized && <span className="badge bg-warning text-dark ms-1">Tap Trust</span>}
                  {readIds.includes(d.deviceId) && <span className="badge bg-info ms-1">Added</span>}
                </span>
                <button type="button" className="btn btn-sm btn-primary" disabled={step !== null} onClick={() => readChosenIphone(d)}>
                  Read
                </button>
              </div>
            ))}
          </div>
        )}

        {step && (
          <div className={`alert ${step === 'allowOnPhone' || step === 'trustOnIphone' ? 'alert-warning' : 'alert-info'} mt-2 mb-0 py-2`}>
            <i className="ti ti-info-circle me-1"></i>
            {STEP_TEXT[step]}
          </div>
        )}

        {error && (
          <div className="alert alert-danger mt-2 mb-0 py-2">
            <i className="ti ti-plug-connected-x me-1"></i>
            {error}
          </div>
        )}
        {reader.status === 'ready' && reader.toolsProblem && (
          <div className="alert alert-warning mt-2 mb-0 py-2">
            <i className="ti ti-brand-apple me-1"></i>
            {reader.toolsProblem}
          </div>
        )}

        {showHelp && (
          <div className="border rounded p-3 mt-3 bg-light small">
            <div className="fw-semibold mb-1"><i className="ti ti-brand-android me-1"></i>Android (nothing to install)</div>
            <ol className="mb-2 ps-3">
              <li>Open the POS in Google Chrome or Microsoft Edge on this computer.</li>
              <li>On the phone: Settings &gt; About phone, tap <em>Build number</em> 7 times, then Settings &gt; Developer options &gt; turn on <em>USB debugging</em>.</li>
              <li>Plug in the phone, unlock it, press <em>{actionLabel}</em>, pick the phone in the browser window.</li>
              <li>Tap <em>Allow</em> on the phone (tick "Always allow from this computer"). The form fills in; check it before saving.</li>
              <li>If the phone is "in use by another program", close ADB / phone-manager apps and other POS tabs, then re-plug it.</li>
            </ol>
            <div className="fw-semibold mb-1"><i className="ti ti-brand-apple me-1"></i>iPhone (once per computer)</div>
            <ol className="mb-2 ps-3">
              {onMac ? (
                <li>Press <em>Install iPhone reader (Mac)</em> and run the command it shows in Terminal. Use Chrome or Edge on the Mac. The page connects by itself.</li>
              ) : (
                <li>Press <em>Install iPhone reader</em>, open the downloaded Setup and press Yes. The page connects by itself.</li>
              )}
              <li>Plug in the iPhone, unlock it, press <em>{actionLabel}</em>, tap <em>Trust</em> on the iPhone and enter the passcode.</li>
              {onMac ? (
                <li>To remove it, run in Terminal: <code>bash ~/Library/Application\ Support/AsyntexPhoneReader/install-mac.sh uninstall</code></li>
              ) : (
                <li>To remove it: Windows Settings &gt; Apps &gt; Installed apps &gt; <em>Asyntex Phone Reader</em> &gt; Uninstall.</li>
              )}
            </ol>
            <button type="button" className="btn btn-link btn-sm p-0" onClick={() => setShowAdvanced((s) => !s)}>
              {showAdvanced ? 'Hide' : 'Show'} iPhone reader settings
            </button>
            {showAdvanced && (
            <div className="row g-2 align-items-end mt-1">
              <div className="col-md-5">
                <label className="form-label mb-1">Reader address</label>
                <input className="form-control form-control-sm" value={settings.url} placeholder={DEFAULT_READER_URL} onChange={(e) => setSettings({ ...settings, url: e.target.value })} />
              </div>
              <div className="col-md-5">
                <label className="form-label mb-1">Key (set by itself; else from POS-key.txt in the install folder, on a Mac from appsettings.Production.json)</label>
                <input className="form-control form-control-sm" type="password" value={settings.apiKey} onChange={(e) => setSettings({ ...settings, apiKey: e.target.value })} />
              </div>
              <div className="col-md-2">
                <button type="button" className="btn btn-sm btn-primary w-100" onClick={saveSettings}>Save</button>
              </div>
            </div>
            )}
            {reader.status === 'offline' && reader.message && <div className="text-warning-emphasis mt-2">{reader.message}</div>}
          </div>
        )}
      </div>
    </div>
  );
};

export default ConnectedPhonePanel;
