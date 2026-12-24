# Minimal helper for size/start-up comparison (same contract as the Go one). aiohttp server + client.
import asyncio, json, time
from aiohttp import web, ClientSession, TCPConnector, WSMsgType
async def v0(req):
    if req.host != '127.0.0.1:47302' or req.headers.get('Origin') != 'https://postboy.example.com':
        return web.Response(status=403)
    ws = web.WebSocketResponse(max_msg_size=64 << 20); await ws.prepare(req)
    async with ClientSession(connector=TCPConnector(limit=0, limit_per_host=0)) as s:
        async for m in ws:
            if m.type != WSMsgType.TEXT: break
            b = json.loads(m.data); sem = asyncio.Semaphore(b['concurrency']); t0 = time.perf_counter(); ok = 0
            async def one():
                nonlocal ok
                async with sem:
                    try:
                        async with s.get(b['url']) as r: await r.read(); ok += 1
                    except Exception: pass
            await asyncio.gather(*[one() for _ in range(b['n'])])
            await ws.send_str(json.dumps({'ok': ok, 'wallMs': round((time.perf_counter() - t0) * 1000)}))
    return ws
app = web.Application(); app.router.add_get('/v0', v0)
print('listening', flush=True)
web.run_app(app, host='127.0.0.1', port=47302, print=None)
