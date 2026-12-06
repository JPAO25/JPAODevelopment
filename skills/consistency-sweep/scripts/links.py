#!/usr/bin/env python3
# Links, anchors and backticked repo paths in every markdown file that don't resolve.
# Usage: python3 links.py <repo>   (run it from outside the repo)
import re,os,sys,glob
os.chdir(sys.argv[1])
md=sorted({f for f in glob.glob('**/*.md',recursive=True) if not f.startswith(('node_modules','.git','dist'))})
slug=lambda h:re.sub(r'[^\w\- ]','',re.sub(r'[`*_~]','',h.strip().lower())).replace(' ','-')
heads={f:{slug(h) for h in re.findall(r'^#+\s+(.*)$',open(f).read(),re.M)} for f in md}
for f in md:
    s=re.sub(r'```.*?```','',open(f).read(),flags=re.S)
    for u in re.findall(r'\]\(([^)\s]+)\)',s):
        if re.match(r'(https?|mailto):',u): continue
        p,_,a=u.partition('#'); t=os.path.normpath(os.path.join(os.path.dirname(f),p)) if p else f
        if not os.path.exists(t): print(f,'|',u,'| missing file')
        elif a and t.endswith('.md') and a.lower() not in heads.get(t,set()): print(f,'|',u,'| missing anchor')
    for p in re.findall(r'`((?:docs|scripts|src|db|tests|data|supabase|worker|config|assets|\.github)/[\w./-]+)`',s):
        p=p.rstrip('.,')
        if not os.path.exists(p): print(f,'|',p,'| missing path')
