// Worker side of the JSON round-trip test.
self.onmessage = (e) => {
  const { mode, payload } = e.data;
  if (mode === 'parse-return-object') { self.postMessage(JSON.parse(payload)); return; }
  if (mode === 'parse-return-pretty') { self.postMessage(JSON.stringify(JSON.parse(payload), null, 2)); return; }
  if (mode === 'parse-return-verdict') { const o = JSON.parse(payload); self.postMessage({ items: o.items.length, ok: true }); return; }
  if (mode === 'bytes-return-verdict') { const o = JSON.parse(new TextDecoder().decode(payload)); self.postMessage({ items: o.items.length, ok: true }); return; }
};
