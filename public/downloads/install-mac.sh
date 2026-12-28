#!/bin/bash
# Asyntex Phone Reader for macOS: reads iPhones plugged into this Mac for the POS (localhost only).
#
# Run from Terminal with the command the POS shows ("Install iPhone reader" on a Mac):
#   curl -fsSL https://pos.example.com/downloads/install-mac.sh | bash -s -- https://pos.example.com
# The argument is the POS address: only that site may use the reader. The app is downloaded from <POS>/downloads.
#
# What it does (no administrator rights needed, except once for Homebrew when it is missing):
#   1. installs the iPhone tools (libimobiledevice) with Homebrew
#   2. copies the reader to ~/Library/Application Support/AsyntexPhoneReader
#   3. starts it now and at every login (LaunchAgent), on http://localhost:5041
# Remove it again:  bash ~/Library/Application\ Support/AsyntexPhoneReader/install-mac.sh uninstall
set -euo pipefail

LABEL="com.asyntex.phonereader"
PORT=5041
DIR="$HOME/Library/Application Support/AsyntexPhoneReader"
AGENT="$HOME/Library/LaunchAgents/$LABEL.plist"
EXE="UsbMobileDeviceInfo.API"

step() { printf '\n\033[36m> %s\033[0m\n' "$1"; }
fail() { printf '\n\033[31mInstall failed: %s\033[0m\n' "$1"; exit 1; }

# all in one function: with "curl | bash" bash reads the script from stdin, so nothing runs before it is complete
main() {
  if [ "$(uname -s)" != "Darwin" ]; then fail "this installer is for macOS."; fi
  if [ "$(id -u)" = "0" ]; then fail "run it as your own user, not with sudo."; fi

  if [ "${1:-}" = "uninstall" ]; then
    step "Removing the Asyntex Phone Reader"
    launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
    rm -f "$AGENT"
    rm -rf "$DIR"
    echo "  Removed. (The iPhone tools from Homebrew are left installed.)"
    exit 0
  fi

  POS="$(printf '%s' "${1:-https://pos.novaphonesbwp.com}" | tr '[:upper:]' '[:lower:]' | sed 's#/*$##')"
  if ! printf '%s' "$POS" | grep -Eq '^https?://[a-z0-9.-]+(:[0-9]+)?$'; then fail "POS address must be like https://pos.example.com"; fi
  # the old address of the same POS keeps working until it is switched off
  ORIGINS="\"$POS\""
  if [ "$POS" = "https://pos.novaphonesbwp.com" ]; then ORIGINS="$ORIGINS, \"https://novamobiles.aanduwholesellerllc.com\""; fi

  case "$(uname -m)" in
    arm64) ARCH=arm64 ;;
    x86_64) ARCH=x64 ;;
    *) fail "unsupported Mac ($(uname -m))." ;;
  esac

  step "iPhone tools (libimobiledevice)"
  BREW=""
  for b in /opt/homebrew/bin/brew /usr/local/bin/brew; do [ -x "$b" ] && BREW="$b" && break; done
  if [ -z "$BREW" ]; then
    echo "  Homebrew is missing: installing it (asks for your Mac password once, a few minutes)..."
    /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)" </dev/tty || fail "Homebrew could not be installed."
    for b in /opt/homebrew/bin/brew /usr/local/bin/brew; do [ -x "$b" ] && BREW="$b" && break; done
    [ -n "$BREW" ] || fail "Homebrew was not found after installing it."
  fi
  if [ -x "$(dirname "$BREW")/idevice_id" ]; then
    echo "  Already installed."
  else
  "$BREW" install libimobiledevice </dev/null || fail "libimobiledevice could not be installed with Homebrew."
  fi

  step "Downloading the reader ($ARCH)"
  TMP="$(mktemp -d)"
  trap 'rm -rf "$TMP"' EXIT
  curl -fL --progress-bar -o "$TMP/app.tar.gz" "$POS/downloads/AsyntexPhoneReader-mac-$ARCH.tar.gz" || fail "download from $POS/downloads failed."

  step "Stopping the old reader (if installed)"
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null && sleep 2 || true

  # keep the key of an earlier install, so browsers already connected stay connected
  KEY=""
  if [ -f "$DIR/appsettings.Production.json" ]; then
    KEY="$(grep -Eo '"Key": *"pr-[0-9a-f]+"' "$DIR/appsettings.Production.json" | head -1 | sed 's/.*"\(pr-[0-9a-f]*\)"/\1/' || true)"
  fi
  if [ ${#KEY} -lt 16 ]; then KEY="pr-$(openssl rand -hex 24)"; fi

  step "Copying files to $DIR"
  mkdir -p "$DIR/logs"
  find "$DIR" -mindepth 1 -maxdepth 1 ! -name logs ! -name appsettings.Production.json -exec rm -rf {} +
  tar -xzf "$TMP/app.tar.gz" -C "$DIR"
  xattr -dr com.apple.quarantine "$DIR" 2>/dev/null || true
  chmod +x "$DIR/$EXE"
  # built on Windows: macOS runs it only once it is signed (ad hoc, on this Mac)
  codesign --force --sign - "$DIR/$EXE" >/dev/null 2>&1 || fail "could not sign the reader (codesign)."
  # kept for uninstalling
  curl -fsSL -o "$DIR/install-mac.sh" "$POS/downloads/install-mac.sh" || true

  step "Writing settings"
  cat > "$DIR/appsettings.Production.json" <<JSON
{
  "Urls": "http://localhost:$PORT",
  "Cors": { "AllowedOrigins": [ $ORIGINS ] },
  "Authentication": { "ApiKeys": [ { "Name": "pos", "Key": "$KEY" } ] },
  "Adb": { "Enabled": false },
  "Serilog": {
    "WriteTo": [ { "Name": "File", "Args": { "path": "$DIR/logs/reader-.log", "rollingInterval": "Day", "retainedFileCountLimit": 14 } } ]
  }
}
JSON
  chmod 600 "$DIR/appsettings.Production.json"

  step "Starting it now and at every login"
  mkdir -p "$(dirname "$AGENT")"
  cat > "$AGENT" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>$DIR/$EXE</string></array>
  <key>WorkingDirectory</key><string>$DIR</string>
  <key>EnvironmentVariables</key><dict>
    <key>ASPNETCORE_ENVIRONMENT</key><string>Production</string>
    <key>PATH</key><string>$(dirname "$BREW"):/usr/bin:/bin:/usr/sbin:/sbin</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$DIR/logs/stdout.log</string>
  <key>StandardErrorPath</key><string>$DIR/logs/stderr.log</string>
</dict>
</plist>
PLIST
  launchctl bootstrap "gui/$(id -u)" "$AGENT" || fail "launchctl could not start the reader."

  step "Checking the reader"
  ok=""
  for _ in $(seq 1 20); do
    sleep 1
    if curl -fs "http://localhost:$PORT/health" >/dev/null 2>&1; then ok=1; break; fi
  done
  [ -n "$ok" ] || fail "the reader did not answer on port $PORT. See $DIR/logs"
  echo "  Reader is running."

  printf '\n\033[32m============================================================\n'
  printf '  Done. Go back to the POS page: it connects by itself.\n'
  printf '  On the iPhone: unlock it, tap "Trust" and enter the passcode.\n'
  printf '============================================================\033[0m\n'
}

main "$@"
