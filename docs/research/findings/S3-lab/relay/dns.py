# Minimal rebinding DNS server on 127.0.0.1:53 for *.rebind.test:
# the first A answer for a name is 127.0.0.2 ("public"), every later one 127.0.0.1 (private).
# AAAA gets an empty answer. TTL 0. Everything else is refused.
import socket, struct, json
seen = {}
s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); s.bind(('127.0.0.1', 53))
log = open('dns.jsonl', 'a')
while True:
    data, addr = s.recvfrom(512)
    tid, flags, qd = struct.unpack('>HHH', data[:6])
    i = 12; labels = []
    while data[i]:
        labels.append(data[i+1:i+1+data[i]].decode()); i += 1 + data[i]
    qname = '.'.join(labels).lower(); qtype = struct.unpack('>H', data[i+1:i+3])[0]
    question = data[12:i+5]
    if not qname.endswith('rebind.test'):
        s.sendto(struct.pack('>HHHHHH', tid, 0x8185, 1, 0, 0, 0) + question, addr); continue
    if qtype == 1:
        n = seen.get(qname, 0); seen[qname] = n + 1
        ip = '127.0.0.2' if n == 0 else '127.0.0.1'
        ans = b'\xc0\x0c' + struct.pack('>HHIH', 1, 1, 0, 4) + socket.inet_aton(ip)
        s.sendto(struct.pack('>HHHHHH', tid, 0x8180, 1, 1, 0, 0) + question + ans, addr)
        log.write(json.dumps({'q': qname, 'type': 'A', 'answer': ip, 'n': n}) + '\n'); log.flush()
    else:
        s.sendto(struct.pack('>HHHHHH', tid, 0x8180, 1, 0, 0, 0) + question, addr)
        log.write(json.dumps({'q': qname, 'type': qtype, 'answer': None}) + '\n'); log.flush()
