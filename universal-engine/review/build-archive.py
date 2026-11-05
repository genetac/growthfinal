"""Build a source-only review archive. Never include private state or dependencies."""
from pathlib import Path
import hashlib
import json
import subprocess
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[1]
DESTINATION = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else ROOT.parent / 'Growthfinal-Universal-Engine-Implementation-v0.1-review.zip'
if DESTINATION.is_relative_to(ROOT):
    raise SystemExit('Archive destination must be outside the source tree')

def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def files():
    paths = []
    for path in ROOT.rglob('*'):
        relative = path.relative_to(ROOT)
        if any(p in {'node_modules', '.git', '__pycache__'} for p in relative.parts):
            continue
        if path.is_symlink():
            raise SystemExit(f'Symlink is not allowed in a review source archive: {relative}')
        if not path.is_file():
            continue
        if path.name in {'keys.json', 'configuration.json', '.env'} or path.name.endswith(('.token', '.sqlite', '.sqlite-wal', '.sqlite-shm')) or path.name.startswith('erasures.log'):
            raise SystemExit(f'Private state must not be packaged: {relative}')
        paths.append(path)
    return sorted(paths, key=lambda p: p.relative_to(ROOT).as_posix())

code_paths = []
for path in files():
    name = path.relative_to(ROOT).as_posix()
    if name.startswith(('universal-engine/src/', 'universal-engine/bin/', 'universal-engine/test/', 'universal-engine/web/', 'integration/', 'examples/', 'deploy/', '.github/')) or name in {'package.json', '.dockerignore', '.gitignore', 'universal-engine/package.json', 'universal-engine/package-lock.json', 'universal-engine/tsconfig.contracts.json'} or name.startswith('review/') and path.suffix in {'.mjs', '.py'}:
        code_paths.append({'path': name, 'sha256': sha(path)})
digest_input = ''.join(p['sha256']+'  '+p['path']+'\n' for p in code_paths).encode()
code = {'algorithm': 'SHA-256 over sorted per-file SHA-256 rows', 'codeDigest': hashlib.sha256(digest_input).hexdigest(), 'files': code_paths}
(ROOT/'review/SOURCE-DIGEST.json').write_text(json.dumps(code, indent=2)+'\n')
paths = [p for p in files() if p.relative_to(ROOT).as_posix() != 'review/DISTRIBUTION.sha256']
(ROOT/'review/DISTRIBUTION.sha256').write_text(''.join(sha(p)+'  '+p.relative_to(ROOT).as_posix()+'\n' for p in paths))
subprocess.run(['node', str(ROOT/'review/verify.mjs')], cwd=ROOT, check=True)
DESTINATION.parent.mkdir(parents=True, exist_ok=True)
with zipfile.ZipFile(DESTINATION, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
    for path in files():
        info = zipfile.ZipInfo(ROOT.name+'/'+path.relative_to(ROOT).as_posix(), date_time=(2026,11,4,0,0,0))
        info.compress_type = zipfile.ZIP_DEFLATED
        info.external_attr = (0o100644 << 16)
        archive.writestr(info, path.read_bytes())
print(json.dumps({'archive': str(DESTINATION), 'bytes': DESTINATION.stat().st_size, 'sha256': sha(DESTINATION), 'codeDigest': code['codeDigest'], 'files': len(files()), 'independentApproval': 'pending'}))
