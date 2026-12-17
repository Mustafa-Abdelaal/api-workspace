# Loopback stand-ins for the relay lab. 127.0.0.2/.3 play "the internet" (the lab copy of
# ProxyService lets them through); 127.0.0.1 plays a private service the guard must protect.
import http.server, threading, json, sys, time
LOG = open('hits.jsonl', 'a')
def handler(name, redirect=None, hold=0):
    class H(http.server.BaseHTTPRequestHandler):
        def _go(self):
            n = int(self.headers.get('content-length') or 0); self.rfile.read(n)
            LOG.write(json.dumps({'server': name, 'method': self.command, 'path': self.path, 'headers': dict(self.headers)}) + '\n'); LOG.flush()
            if hold: time.sleep(hold)
            if redirect:
                self.send_response(302); self.send_header('Location', redirect); self.end_headers(); return
            body = f'hello from {name}'.encode()
            self.send_response(200); self.send_header('content-length', str(len(body))); self.end_headers(); self.wfile.write(body)
        do_GET = do_POST = do_PUT = do_DELETE = _go
        def log_message(self, *a): pass
    return H
for host, port, name, redir in [
    ('127.0.0.2', 18500, 'public-target', None),
    ('127.0.0.1', 18500, 'PRIVATE-service', None),
    ('127.0.0.2', 18501, 'public-redirector', 'http://127.0.0.3:18502/landing'),
    ('127.0.0.2', 18503, 'public-same-origin-redirector', '/landing-same'),
    ('127.0.0.3', 18502, 'third-party-landing', None),
]:
    srv = http.server.ThreadingHTTPServer((host, port), handler(name, redir))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
print('relay servers up', flush=True)
threading.Event().wait()
