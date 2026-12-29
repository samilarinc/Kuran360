#!/bin/sh
# Installs Kuran360 for the current user on Linux, without root; running it again brings the newest version.
#   curl -fsSL https://kuran360.com/install.sh | bash
#   curl -fsSL https://kuran360.com/install.sh | bash -s -- --uninstall
# The AppImage keeps itself up to date (desktop/updates.js).
set -eu

RELEASE=https://github.com/samilarinc/Kuran360/releases/latest/download
DATA="${XDG_DATA_HOME:-$HOME/.local/share}"
APP_DIR="$DATA/kuran360"
APP="$APP_DIR/Kuran360.AppImage"
# The app's own window and tray use this name, so the launcher and the window share an icon
ID=kuran360-desktop
ENTRY="$DATA/applications/$ID.desktop"
ICON="$DATA/icons/hicolor/512x512/apps/$ID.png"
AUTOSTART="${XDG_CONFIG_HOME:-$HOME/.config}/autostart/$ID.desktop"
COMMAND="$HOME/.local/bin/kuran360"
TEMP=

case "${LC_ALL:-${LC_MESSAGES:-${LANG:-}}}" in tr*) TURKISH=1 ;; *) TURKISH= ;; esac
say() { if [ -n "$TURKISH" ]; then printf '%s\n' "$1"; else printf '%s\n' "$2"; fi; }
fail() { say "$1" "$2" >&2; exit 1; }
refresh_menu() {
    if command -v update-desktop-database >/dev/null 2>&1; then update-desktop-database -q "$DATA/applications" || true; fi
}

uninstall() {
    rm -f "$APP" "$ENTRY" "$ICON" "$AUTOSTART"
    if [ -L "$COMMAND" ] && [ "$(readlink "$COMMAND")" = "$APP" ]; then rm -f "$COMMAND"; fi
    rmdir "$APP_DIR" 2>/dev/null || true
    refresh_menu
    say 'Kuran360 kaldırıldı.' 'Kuran360 is removed.'
}

install_app() {
    [ "$(uname -s)" = Linux ] || fail 'Bu komut yalnızca Linux içindir: https://kuran360.com' 'This command is for Linux only: https://kuran360.com'
    case "$(uname -m)" in x86_64 | amd64) ;; *) fail 'Kuran360 yalnızca 64 bit Intel/AMD bilgisayarlarda çalışır.' 'Kuran360 runs on 64-bit Intel/AMD computers only.' ;; esac
    [ "$(id -u)" != 0 ] || fail 'sudo olmadan çalıştırın, yalnızca sizin hesabınıza kurulur.' 'Run it without sudo: it installs for your own account.'
    for tool in curl sha512sum base64 od awk; do
        command -v "$tool" >/dev/null 2>&1 || fail "Önce $tool kurulmalı." "$tool is needed first."
    done

    mkdir -p "$APP_DIR" "${ENTRY%/*}" "${ICON%/*}" "${COMMAND%/*}"
    # Next to the app, so the finished file is moved into place in one step, even while the old one runs
    TEMP="$(mktemp -d "$APP_DIR/.install.XXXXXX")"
    trap 'rm -rf "$TEMP"' EXIT
    trap 'exit 130' INT TERM

    say 'Kuran360 indiriliyor…' 'Downloading Kuran360…'
    curl -fsSL --retry 3 -o "$TEMP/latest.yml" "$RELEASE/latest-linux.yml"
    curl -fL --retry 3 --progress-bar -o "$TEMP/app" "$RELEASE/Kuran360.AppImage"
    wanted="$(awk '$2 == "url:" { ours = $3 == "Kuran360.AppImage" } ours && $1 == "sha512:" { print $2; exit }' "$TEMP/latest.yml" | base64 -d | od -An -v -tx1 | tr -d ' \n')"
    found="$(sha512sum "$TEMP/app" | cut -d' ' -f1)"
    [ -n "$wanted" ] && [ "$wanted" = "$found" ] || fail 'İnen dosya bozuk, tekrar deneyin.' 'The download is damaged, try again.'

    chmod 755 "$TEMP/app"
    (cd "$TEMP" && ./app --appimage-extract "usr/share/icons/hicolor/512x512/apps/$ID.png" >/dev/null)
    mv -f "$TEMP/squashfs-root/usr/share/icons/hicolor/512x512/apps/$ID.png" "$ICON"
    mv -f "$TEMP/app" "$APP"

    # An AppImage mounts itself with fusermount; without it, it has to unpack itself at every start
    launch="\"$APP\""
    command -v fusermount3 >/dev/null 2>&1 || command -v fusermount >/dev/null 2>&1 || launch="env APPIMAGE_EXTRACT_AND_RUN=1 $launch"
    cat > "$ENTRY" <<EOF
[Desktop Entry]
Type=Application
Name=Kuran360
Comment=Kur'an okuma ve dinleme
Exec=$launch %U
Icon=$ICON
StartupWMClass=$ID
Categories=Education;
Terminal=false
EOF
    if [ ! -e "$COMMAND" ] || [ -L "$COMMAND" ]; then ln -sfn "$APP" "$COMMAND"; fi
    refresh_menu

    version="$(awk '$1 == "version:" { print $2; exit }' "$TEMP/latest.yml")"
    say "Kuran360 $version kuruldu, uygulamalar menüsünden açabilirsiniz." "Kuran360 $version is installed, open it from your applications menu."
    if [ -e /opt/Kuran360 ]; then
        say 'Eski .deb kurulumu da duruyor, kaldırmak için: sudo apt remove kuran360-desktop' 'The older .deb is still installed, to remove it: sudo apt remove kuran360-desktop'
    fi
}

# Everything is in functions, so a download of this script that breaks off runs nothing
case "${1:-}" in
    --uninstall) uninstall ;;
    '') install_app ;;
    *) fail "Bilinmeyen seçenek: $1" "Unknown option: $1" ;;
esac
