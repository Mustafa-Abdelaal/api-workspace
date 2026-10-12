#!/bin/bash
# Postinst for the .deb: electron-builder's default after-install.tpl plus the AppArmor
# profile. electron-builder fills in its dollar-brace macros at build time (an unknown
# name fails the build), so plain shell variables here are written $name, never braced.

if type update-alternatives 2>/dev/null >&1; then
    # Remove previous link if it doesn't use update-alternatives
    if [ -L '/usr/bin/${executable}' -a -e '/usr/bin/${executable}' -a "`readlink '/usr/bin/${executable}'`" != '/etc/alternatives/${executable}' ]; then
        rm -f '/usr/bin/${executable}'
    fi
    update-alternatives --install '/usr/bin/${executable}' '${executable}' '/opt/${sanitizedProductName}/${executable}' 100 || ln -sf '/opt/${sanitizedProductName}/${executable}' '/usr/bin/${executable}'
else
    ln -sf '/opt/${sanitizedProductName}/${executable}' '/usr/bin/${executable}'
fi

# Ubuntu 24.04+ lets an unprivileged program create user namespaces (which Chromium's
# sandbox needs) only when an AppArmor profile allows it. Install that profile wherever
# this AppArmor can parse it; older AppArmor (no abi 4.0 / userns rule) skips it.
apparmor_profile='/etc/apparmor.d/${executable}'
profile_loaded=false
if hash apparmor_parser 2>/dev/null && [ -d /etc/apparmor.d ]; then
    profile_tmp=$(mktemp)
    cat > "$profile_tmp" <<'EOF'
abi <abi/4.0>,
include <tunables/global>

profile ${executable} /opt/${sanitizedProductName}/${executable} flags=(unconfined) {
  userns,

  # Site-specific additions and overrides. See local/README for details.
  include if exists <local/${executable}>
}
EOF
    if apparmor_parser --skip-kernel-load --debug "$profile_tmp" >/dev/null 2>&1; then
        install -m 0644 "$profile_tmp" "$apparmor_profile"
        if apparmor_parser --replace --write-cache --skip-read-cache "$apparmor_profile" >/dev/null 2>&1; then
            profile_loaded=true
        fi
    fi
    rm -f "$profile_tmp"
fi

# chrome-sandbox is the setuid fallback Chromium uses when it can't create a user
# namespace. The namespace test below runs as root, which AppArmor never restricts, so
# it can't see the restriction on its own — check the sysctl too.
userns_restricted=$(cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns 2>/dev/null)
if ! { [[ -L /proc/self/ns/user ]] && unshare --user true 2>/dev/null; }; then
    # No working user namespaces at all
    sandbox_mode=4755
elif [ "$userns_restricted" = 1 ] && [ "$profile_loaded" != true ]; then
    # Restricted for users, and the profile that lifts it couldn't be loaded
    sandbox_mode=4755
else
    sandbox_mode=0755
fi
chown root:root '/opt/${sanitizedProductName}/chrome-sandbox' || true
chmod "$sandbox_mode" '/opt/${sanitizedProductName}/chrome-sandbox' || true

if hash update-mime-database 2>/dev/null; then
    update-mime-database /usr/share/mime || true
fi

if hash update-desktop-database 2>/dev/null; then
    update-desktop-database /usr/share/applications || true
fi
