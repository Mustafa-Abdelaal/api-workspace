import subprocess, sys, time, resource, json, os
label = sys.argv[1]; cmd = sys.argv[2:]
t0 = time.time()
p = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
wall = time.time() - t0
ru = resource.getrusage(resource.RUSAGE_CHILDREN)
out = p.stdout.decode(errors="replace")
open(f"./{label}.log","w").write(out)
rec = {"label": label, "date": "2026-12-20", "wall_s": round(wall, 2), "user_s": round(ru.ru_utime, 2), "sys_s": round(ru.ru_stime, 2), "maxrss_mb": round(ru.ru_maxrss/1024), "exit": p.returncode, "tail": [l for l in out.strip().splitlines() if 'Test' in l or 'Duration' in l][-4:]}
print(json.dumps(rec))
with open("./results.jsonl", "a") as f: f.write(json.dumps(rec) + "\n")
