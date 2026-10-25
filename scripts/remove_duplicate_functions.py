#!/usr/bin/env python3
"""
scripts/remove_duplicate_functions.py

Removes the earlier (simpler) declarations of functions that are also
declared later in sidepanel.js with more complete implementations.

B0 §C.1.5 fix. After removal, `node --check sidepanel.js` should pass.

Duplicates identified:
  jobLabel     (L2067 removed earlier, kept L2809)
  jobIcon      (L2073 simpler, keep L2817 more complete with 'brief' case)
  renderOperations (L1073 simpler, keep L2965 V5.8 version)
  refreshAiTab     (L1206 simpler, keep L2986 V5.8 version with brief btn)
  openAiJob        (L2186 simpler, keep L3009 V5.8 version with brief case)

The script reads sidepanel.js, removes the byte ranges for each earlier
function, and writes the file back. Idempotent: if the functions are
already removed, it's a no-op.
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'sidepanel.js'

# (function_name, approx_line_to_look_near) — we search for the FIRST
# `^function NAME(` occurrence and remove from there to the next `^}` line.
# If the function only appears once, we skip it (already removed).
TARGETS = ['renderOperations', 'refreshAiTab', 'jobIcon', 'openAiJob', 'renderDestinationCards', 'queueAiBatch']

src = SRC.read_text()
lines = src.split('\n')

# Find all `^function NAME(` or `^async function NAME(` line indices (0-based)
fn_starts = {}
for i, line in enumerate(lines):
    m = re.match(r'^(?:async\s+)?function\s+(\w+)\s*\(', line)
    if m:
        fn_starts.setdefault(m.group(1), []).append(i)

lines_to_remove = []  # list of (start_idx_inclusive, end_idx_inclusive)
removed_log = []

for name in TARGETS:
    starts = fn_starts.get(name, [])
    if len(starts) < 2:
        removed_log.append(f'{name}: appears {len(starts)} time(s), no removal needed')
        continue
    # Remove the FIRST occurrence (the simpler one); keep later (more complete).
    start_idx = starts[0]
    # Find the next `^}` line at or after start_idx
    end_idx = None
    for j in range(start_idx, len(lines)):
        if lines[j] == '}':
            end_idx = j
            break
    if end_idx is None:
        removed_log.append(f'{name}: could not find closing brace, skipped')
        continue
    lines_to_remove.append((start_idx, end_idx))
    removed_log.append(f'{name}: removing lines {start_idx+1}-{end_idx+1} (1-based)')

# Sort ranges in reverse so we can delete without shifting indices.
lines_to_remove.sort(reverse=True)
for start_idx, end_idx in lines_to_remove:
    del lines[start_idx:end_idx+1]

# Write back.
SRC.write_text('\n'.join(lines))

print('sidepanel.js duplicate-function removal complete.')
for entry in removed_log:
    print(f'  {entry}')
