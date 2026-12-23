"""Rebuild the font subsets after changing any text.
Needs: pip install fonttools brotli. Pass the folder holding the full OFL fonts:
  python scripts/fonts.py <folder>
Expected files: Anton.ttf, NotoSerifTC[wght].ttf, NotoSansTC[wght].ttf, NotoSansJP-Bold.otf, DelaGothicOne.ttf
"""
import io, re, sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

root = Path(__file__).resolve().parent.parent
src, out = Path(sys.argv[1]), root / 'src/assets/fonts'
out.mkdir(parents=True, exist_ok=True)
read = lambda p: (root / p).read_text('utf8')
latin = ''.join(map(chr, range(32, 127))) + ''.join(map(chr, range(0xA0, 0x180))) + '–—‘’“”…−×→←✔✎'
zh = read('src/i18n/zh.ts') + read('index.html') + '中文日本語、。，！？：；「」（）｜・～'
ja = read('src/i18n/ja.ts') + '中文日本語、。！？「」（）｜・～ー'
heads = lambda s: ''.join(re.findall(r"(?:headline\d|lead|raw|mixed|dropTitle|reviewTitle|videoTitle|demoTitle|loudness|align|phone): '([^']*)'", s)) + '。，！？、（）'

JOBS = (
    ('poster', 'Anton.ttf', latin, None),
    ('serif-zh', 'NotoSerifTC[wght].ttf', heads(zh) + latin, {'wght': 900}),
    ('sans-zh', 'NotoSansTC[wght].ttf', zh + latin, {'wght': (500, 900)}),
    ('head-ja', 'DelaGothicOne.ttf', heads(ja) + latin, None),
    ('sans-ja', 'NotoSansJP-Bold.otf', ja + latin, None),
)


def make(job):
    name, file, text, axis = job
    f = TTFont(src / file, lazy=True)
    cmap = f.getBestCmap()
    miss = sorted({c for c in text if ord(c) > 0x2E7F and ord(c) not in cmap})
    o = subset.Options(); o.layout_features = ['kern', 'liga', 'palt', 'locl', 'ccmp', 'tnum']; o.hinting = False; o.notdef_outline = True
    # Subset first: instancing a few hundred glyphs is far quicker than instancing the whole family.
    s = subset.Subsetter(o); s.populate(text=text); s.subset(f)
    if axis:
        raw = io.BytesIO(); f.save(raw); raw.seek(0)
        f = instantiateVariableFont(TTFont(raw), axis)
    f.flavor = 'woff2'; p = out / f'{name}.woff2'; f.save(p)
    return f"{name} {p.stat().st_size} missing: {''.join(miss) or 'none'}"


if __name__ == '__main__':
    with ProcessPoolExecutor(3) as pool:  # three at a time keeps memory modest
        for line in pool.map(make, JOBS): print(line)
