#!/usr/bin/env python3
"""Make a deterministic, source-only review archive; never inspect or alter a Growthfinal checkout."""
import hashlib,os,sys,zipfile,re
from pathlib import Path

root=Path(__file__).resolve().parents[1]
dest=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else root.parent/'Growthfinal-Expansion-Review.zip'
if root in dest.parents: raise SystemExit('archive destination must be outside the source folder')
exclude={'node_modules','.git','__pycache__'}
files=[]
for path in sorted(root.rglob('*')):
    if any(part in exclude for part in path.relative_to(root).parts):continue
    if path.is_symlink():raise SystemExit(f'symlink not accepted: {path}')
    if path.is_file() and path.name!='MANIFEST.sha256':
        if any(part in {'private','credentials'} for part in path.relative_to(root).parts) or re.search(r'\.(?:sqlite(?:-wal|-shm)?|db(?:-wal|-shm)?|gfb|key|partial)$',path.name) or path.name in {'.env','keys.json'}:raise SystemExit(f'private/runtime file refused: {path}')
        files.append(path)
if not files:raise SystemExit('no package files found')
manifest=''.join(f'{hashlib.sha256(p.read_bytes()).hexdigest()}  {p.relative_to(root).as_posix()}\n' for p in files)
(root/'MANIFEST.sha256').write_text(manifest,encoding='utf-8',newline='\n')
files.append(root/'MANIFEST.sha256')
tmp=dest.with_suffix(dest.suffix+'.partial')
with zipfile.ZipFile(tmp,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as archive:
    for path in sorted(files):
        rel=path.relative_to(root).as_posix()
        info=zipfile.ZipInfo(f'{root.name}/{rel}',date_time=(1980,1,1,0,0,0))
        info.create_system=3;info.external_attr=0o100644<<16;info.compress_type=zipfile.ZIP_DEFLATED
        archive.writestr(info,path.read_bytes(),compress_type=zipfile.ZIP_DEFLATED,compresslevel=9)
os.replace(tmp,dest)
print(f'{dest} ({len(files)} files, sha256 {hashlib.sha256(dest.read_bytes()).hexdigest()})')
