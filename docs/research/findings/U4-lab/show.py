import json,sys
for l in open(sys.argv[1]):
  if not l.startswith('{'): continue
  d=json.loads(l)
  for k in ('timeline','entriesRaw','timeOrigin'): d.pop(k,None)
  print(json.dumps(d))
