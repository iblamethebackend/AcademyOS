"""Find (and optionally remove) CSS rules whose selectors only reference classes absent from the source.

Usage: python -I scripts/qa/dead-css.py [--apply] file.css ...
A rule is dead when every selector in its list contains at least one class that never appears in
src/**/*.{ts,tsx,js,mjs} — neither literally nor as a dynamic prefix (`prefix-${...}` / 'prefix-'+).
"""
import re, sys, pathlib

root = pathlib.Path(__file__).resolve().parents[2]
corpus = '\n'.join(p.read_text(encoding='utf-8', errors='ignore') for ext in ('ts', 'tsx', 'js', 'mjs')
                   for p in (root / 'src').rglob(f'*.{ext}'))
dynamic = set(re.findall(r'([A-Za-z][\w-]*-)\$\{', corpus)) | set(re.findall(r"['\"]([A-Za-z][\w-]*-)['\"]\s*\+", corpus))

tokens = set(re.findall(r'[A-Za-z_][\w-]*', corpus))

def used(cls):
    return cls in tokens or any(cls.startswith(d) for d in dynamic)

def selector_dead(sel):
    sel = re.sub(r'\[[^\]]*\]', '', sel)
    classes = re.findall(r'\.(-?[_a-zA-Z][\w-]*)', sel)
    if not classes: return False
    # Inside :is()/:where()/:not()/:has() a single unused option does not kill the selector: be conservative.
    if re.search(r':(is|where|not|has)\(', sel): return all(not used(c) for c in classes)
    return any(not used(c) for c in classes)

def process(text):
    out, i, removed = [], 0, []
    while i < len(text):
        brace = text.find('{', i)
        if brace < 0: out.append(text[i:]); break
        head = text[i:brace]
        # Keep at-rules (media, supports, keyframes, layer) and recurse into their blocks.
        depth, j = 1, brace + 1
        while depth and j < len(text):
            depth += {'{': 1, '}': -1}.get(text[j], 0); j += 1
        block = text[brace + 1:j - 1]
        prelude = head.strip().split('}')[-1].strip()
        lead = head[:len(head) - len(head.lstrip())]
        if prelude.startswith('@'):
            if re.match(r'@(media|supports|layer|container)', prelude):
                inner, r = process(block); removed += r
                if inner.strip(): out.append(head + '{' + inner + '}')
            else: out.append(text[i:j])
        else:
            sels = [s for s in re.split(r',(?![^(]*\))', prelude) if s.strip()]
            if sels and all(selector_dead(s) for s in sels): removed.append(prelude[:110])
            else: out.append(text[i:j])
        i = j
    return ''.join(out), removed

apply = '--apply' in sys.argv
for name in [a for a in sys.argv[1:] if a != '--apply']:
    path = pathlib.Path(name)
    text = path.read_text(encoding='utf-8')
    new, removed = process(text)
    print(f'{name}: {len(removed)} dead rules, {len(text) - len(new)} bytes')
    for r in removed[:400]: print('   ', r)
    if apply and removed: path.write_text(new, encoding='utf-8', newline='\n')
