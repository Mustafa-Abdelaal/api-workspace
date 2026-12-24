import sys
ev=[]
for line in open(sys.argv[1]):
    t,k,p=line.split(); ev.append((float(t),1 if k=='start' else -1))
ev.sort(); cur=mx=0
for t,d in ev: cur+=d; mx=max(mx,cur)
starts=sorted(t for t,d in ev if d==1)
print('requests',len(starts),'max concurrent in PHP',mx,'first->last start ms',round((starts[-1]-starts[0])*1000,1))
