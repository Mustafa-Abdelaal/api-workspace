#!/bin/bash
# Postrm for the .deb: electron-builder's default after-remove.tpl plus removing the
# AppArmor profile after-install.sh installed. Macros are filled in at build time.

# Delete the link to the binary
if type update-alternatives >/dev/null 2>&1; then
    update-alternatives --remove '${executable}' '/usr/bin/${executable}'
else
    rm -f '/usr/bin/${executable}'
fi

# Only on removal: an upgrade to a later version reinstalls the profile in its postinst.
apparmor_profile='/etc/apparmor.d/${executable}'
if { [ "$1" = remove ] || [ "$1" = purge ]; } && [ -f "$apparmor_profile" ]; then
    if hash apparmor_parser 2>/dev/null; then
        apparmor_parser --remove "$apparmor_profile" >/dev/null 2>&1 || true
    fi
    rm -f "$apparmor_profile"
fi
