# WebKitGTK (WebKit 6.0 API) loading the probe page from a non-loopback https origin. Lab only.
import gi, sys
gi.require_version('Gtk', '4.0'); gi.require_version('WebKit', '6.0')
from gi.repository import Gtk, WebKit, GLib
print('WebKitGTK', WebKit.get_major_version(), WebKit.get_minor_version(), WebKit.get_micro_version(), flush=True)
sess = WebKit.NetworkSession.get_default()
sess.set_tls_errors_policy(WebKit.TLSErrorsPolicy.IGNORE)        # lab self-signed page cert only
sess.set_proxy_settings(WebKit.NetworkProxyMode.NO_PROXY, None)  # lab: local addresses only
Gtk.init()
views = []
def make_view(related=None):
    v = WebKit.WebView(related_view=related) if related else WebKit.WebView()
    s = v.get_settings(); s.set_javascript_can_open_windows_automatically(True); s.set_enable_write_console_messages_to_stdout(True)
    v.connect('create', lambda view, action: make_view(view))
    win = Gtk.Window(); win.set_child(v); win.present(); views.append(v)
    return v
v = make_view()
v.load_uri('https://192.0.2.2:8443/?auto&engine=webkitgtk-' + '.'.join(map(str, (WebKit.get_major_version(), WebKit.get_minor_version(), WebKit.get_micro_version()))))
loop = GLib.MainLoop()
GLib.timeout_add_seconds(int(sys.argv[1]) if len(sys.argv) > 1 else 70, loop.quit)
loop.run()
