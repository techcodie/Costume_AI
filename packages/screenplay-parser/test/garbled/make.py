"""
Draws the PDFs in this folder: made-up sentences (texts.json) and a made-up
script, set the way exporters that garble text set them.

Not run by the tests. The PDFs are committed; this is how they were made:

    python3 -m venv v && v/bin/pip install fonttools uharfbuzz
    v/bin/python make.py <folder of Noto fonts> && node chrome.mjs <folder of Noto fonts>

The fonts are Noto (github.com/notofonts) and Lateef (github.com/google/fonts),
under the SIL Open Font License. Only what a file needs of a font is embedded in it.

`plain`: the text map covers only glyphs that are characters by themselves.
`none`: no text map at all.
`complete`: every glyph is mapped, a joined shape to all the letters in it.
`no-tables`: as `plain`, and the font's own tables are gone too, so nothing in
the file says what the other glyphs are.
`private-use`: as `no-tables`, with accented letters mapped to private numbers.
"""
import io, json, os, sys, tempfile, unicodedata, zlib
import uharfbuzz as hb
from fontTools import subset
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

HERE = os.path.dirname(os.path.abspath(__file__))


def subsetted(path, text):
    font = TTFont(path)
    options = subset.Options(layout_features=['*'], notdef_outline=True, glyph_names=False, hinting=False)
    s = subset.Subsetter(options)
    # The stand-ins a whole CJK font serves with the same glyph: the radical U+2F76 is drawn by U+7C73.
    radicals = ''.join(c for c in map(chr, range(0x2F00, 0x2FD6)) if unicodedata.normalize('NFKC', c) in text)
    s.populate(text=text + ' ' + radicals)
    s.subset(font)
    for tag in ('GPOS', 'GDEF', 'STAT', 'fvar', 'gvar', 'avar', 'HVAR', 'MVAR', 'VORG', 'vhea', 'vmtx', 'BASE', 'DSIG'):
        if tag in font:
            del font[tag]
    out = io.BytesIO()
    font.save(out)
    return out.getvalue()


def without_tables(raw):
    font = TTFont(io.BytesIO(raw))
    for tag in ('GSUB', 'cmap'):
        if tag in font:
            del font[tag]
    out = io.BytesIO()
    font.save(out)
    return out.getvalue()


def stream(data, extra=''):
    z = zlib.compress(data, 9)
    return f'<</Length {len(z)}/Filter/FlateDecode{extra}>>stream\n'.encode() + z + b'\nendstream'


def build(name, fontfile, pages, mode, whole=False):
    """pages: a list of pages, each a list of (x, y from the top, text)."""
    text = ''.join(t for page in pages for _, _, t in page)
    raw = open(fontfile, 'rb').read() if whole else subsetted(fontfile, text)
    font = TTFont(io.BytesIO(raw))
    face = hb.Face(raw)
    shaper = hb.Font(face)
    cff = 'CFF ' in font
    names = font.getGlyphOrder()
    top = font['CFF '].cff.topDictIndex[0] if cff else None
    # A CID-keyed font numbers its characters by CID, which is not the glyph's index.
    cid = (lambda g: int(top.charset[g][3:]) if g else 0) if cff and hasattr(top, 'ROS') else (lambda g: g)

    advances = {}
    joined = {}
    drawn = []
    for page in pages:
        rows = []
        for x, y, t in page:
            buffer = hb.Buffer()
            buffer.add_str(t)
            buffer.guess_segment_properties()
            hb.shape(shaper, buffer, {})
            glyphs = [i.codepoint for i in buffer.glyph_infos]
            starts = sorted({i.cluster for i in buffer.glyph_infos}) + [len(t)]
            joined.update({i.codepoint: t[i.cluster:starts[starts.index(i.cluster) + 1]] for i in buffer.glyph_infos})
            advances.update({i.codepoint: p.x_advance for i, p in zip(buffer.glyph_infos, buffer.glyph_positions)})
            rows.append((x, y, glyphs))
        drawn.append(rows)

    order = {n: i for i, n in enumerate(names)}
    characters = {}
    typed = {ord(c) for c in text}
    for code, glyph in sorted(font.getBestCmap().items(), key=lambda x: x[0] not in typed):
        characters.setdefault(order[glyph], code)

    if mode == 'private-use':
        characters = {g: 0xE000 + g if u > 127 else u for g, u in characters.items()}

    objects = []

    def add(body):
        objects.append(body if isinstance(body, bytes) else body.encode())
        return len(objects)

    embedded = without_tables(raw) if mode in ('no-tables', 'private-use') else raw
    file = add(stream(embedded, '/Subtype/OpenType' if cff else f'/Length1 {len(embedded)}'))
    mapped = joined if mode == 'complete' else {g: chr(u) for g, u in characters.items()}
    rows = [f'<{cid(g):04x}> <{u.encode("utf-16-be").hex()}>' for g, u in mapped.items()]
    cmap = '/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /X def /CMapType 2 def ' \
           '1 begincodespacerange <0000> <FFFF> endcodespacerange\n'
    for i in range(0, len(rows), 100):
        part = rows[i:i + 100]
        cmap += f'{len(part)} beginbfchar\n' + '\n'.join(part) + '\nendbfchar\n'
    to_unicode = add(stream((cmap + 'endcmap end end').encode()))
    widths = '[' + ' '.join(f'{cid(g)}[{round(shaper.get_glyph_h_advance(g) * 1000 / face.upem)}]' for g in sorted(advances)) + ']'
    descriptor = add(f'<</Type/FontDescriptor/FontName/Made/Flags 4/FontBBox[-500 -500 2000 1500]/ItalicAngle 0'
                     f'/Ascent 1000/Descent -300/CapHeight 700/StemV 80/{"FontFile3" if cff else "FontFile2"} {file} 0 R>>')
    descendant = add(f'<</Type/Font/Subtype/{"CIDFontType0" if cff else "CIDFontType2"}/BaseFont/Made'
                     f'/CIDSystemInfo<</Registry(Adobe)/Ordering(Identity)/Supplement 0>>/FontDescriptor {descriptor} 0 R/W {widths}'
                     + ('' if cff else '/CIDToGIDMap/Identity') + '>>')
    type0 = add(f'<</Type/Font/Subtype/Type0/BaseFont/Made/Encoding/Identity-H/DescendantFonts[{descendant} 0 R]'
                + ('' if mode == 'none' else f'/ToUnicode {to_unicode} 0 R') + '>>')

    contents = [add(stream(('BT /F 12 Tf\n' + ''.join(
        f'1 0 0 1 {x} {792 - y} Tm <{"".join(f"{cid(g):04x}" for g in glyphs)}> Tj\n' for x, y, glyphs in rows) + 'ET').encode()))
        for rows in drawn]
    tree = len(objects) + len(pages) + 1
    kids = [add(f'<</Type/Page/Parent {tree} 0 R/MediaBox[0 0 612 792]/Contents {c} 0 R/Resources<</Font<</F {type0} 0 R>>>>>>')
            for c in contents]
    add(f'<</Type/Pages/Count {len(kids)}/Kids[{" ".join(f"{k} 0 R" for k in kids)}]>>')
    root = add(f'<</Type/Catalog/Pages {tree} 0 R>>')

    out = b'%PDF-1.7\n'
    at = []
    for i, body in enumerate(objects, 1):
        at.append(len(out))
        out += f'{i} 0 obj\n'.encode() + body + b'\nendobj\n'
    xref = len(out)
    out += f'xref\n0 {len(objects) + 1}\n0000000000 65535 f \n'.encode() + b''.join(b'%010d 00000 n \n' % p for p in at)
    out += f'trailer\n<</Size {len(objects) + 1}/Root {root} 0 R>>\nstartxref\n{xref}\n%%EOF\n'.encode()
    open(os.path.join(HERE, name), 'wb').write(out)
    print(name, len(out))


def shared_shape_font(path):
    """A made-up font of boxes where Arabic yeh and Persian yeh begin a word in one shape, as they do in most fonts."""
    letters = ['yeh', 'farsiyeh', 'beh', 'yeh.init', 'beh.fina']
    # The space is number 32 and the letters start at 65, so that unmapped they do not read as control characters.
    names = ['.notdef'] + [f'low{i}' for i in range(31)] + ['space'] + [f'high{i}' for i in range(32)] + letters
    builder = FontBuilder(1000, isTTF=True)
    builder.setupGlyphOrder(names)
    builder.setupCharacterMap({0x20: 'space', 0x64A: 'yeh', 0x6CC: 'farsiyeh', 0x628: 'beh', 0xFEF3: 'yeh.init', 0xFE90: 'beh.fina'})
    pen = TTGlyphPen(None)
    pen.moveTo((50, 0)); pen.lineTo((50, 500)); pen.lineTo((450, 500)); pen.lineTo((450, 0)); pen.closePath()
    box = pen.glyph()
    builder.setupGlyf({n: box if n in letters else TTGlyphPen(None).glyph() for n in names})
    builder.setupHorizontalMetrics({n: (500, 50) for n in names})
    builder.setupHorizontalHeader(ascent=800, descent=-200)
    builder.setupPost()
    builder.addOpenTypeFeatures('languagesystem arab dflt; feature init { sub yeh by yeh.init; sub farsiyeh by yeh.init; } init;'
                                'feature fina { sub beh by beh.fina; } fina;')
    builder.save(path)


def lines(texts):
    return [[(72, 60 + 24 * i, t) for i, t in enumerate(texts)]]


PLACES = ['कार्यालय', 'वर्कशॉप', 'पुस्तकालय', 'रेलवे स्टेशन', 'विद्यालय', 'स्टूडियो', 'मंदिर का द्वार', 'राष्ट्रीय उद्यान', 'अस्पताल', 'ग्रंथालय']
ACTIONS = ['मीना कुर्सी पर बैठी है और चिट्ठी पढ़ रही है।', 'खिड़की के बाहर वर्षा हो रही है।', 'विक्रम द्वार खोलकर भीतर आता है।',
           'मेज़ पर रखा दीपक धीरे धीरे बुझ जाता है।', 'सब लोग चुपचाप एक दूसरे को देखते हैं।']
SPEECH = ['तुमने फिर देर कर दी।', 'रास्ते में बारिश बहुत तेज़ थी।', 'यह चिट्ठी किसने भेजी है?', 'मुझे इसका उत्तर नहीं पता।']


def script(second_way=()):
    """Ten scenes, five to a page pair, each `दृश्य <n> - PLACE - अंदर|बाहर - दिन|रात्रि`.

    Those numbered in `second_way` are `<n>. अंदर|बाहर - PLACE - दिन|रात्रि` instead."""
    pages, page, y = [], [], 72

    def put(x, text, gap):
        nonlocal page, y
        y += gap
        if y > 700:
            pages.append(page)
            page, y = [], 72
        page.append((x, y, text))

    for n, place in enumerate(PLACES, 1):
        side, time = 'अंदर' if n % 2 else 'बाहर', 'दिन' if n % 3 else 'रात्रि'
        put(108, f'{n}. {side} - {place} - {time}' if n in second_way else f'दृश्य {n} - {place} - {side} - {time}', 30)
        # No action line is printed twice in the script written two ways: one that is reads as a heading.
        there = f'{place} में ' if second_way else ''
        put(108, there + ACTIONS[n % 5], 24)
        put(108, there + ACTIONS[(n + 2) % 5], 24)
        put(252, 'मीना' if n % 2 else 'विक्रम', 24)
        put(180, SPEECH[n % 4], 12)
        put(108, there + ACTIONS[(n + 4) % 5], 24)
        put(252, 'विक्रम' if n % 2 else 'मीना', 24)
        put(180, SPEECH[(n + 1) % 4], 12)
        if n == 3:
            # A row of two notes, which is not two people speaking.
            put(108, 'लाल वस्त्र', 24)
            page.append((360, y, 'पुराना चश्मा'))
        if n == 5:
            # Two people speaking at once.
            put(170, 'मीना', 24)
            page.append((400, y, 'विक्रम'))
            put(108, 'मत जाओ, रुको।', 12)
            page.append((340, y, 'मुझे जाना है।'))
    pages.append(page)
    return pages


if __name__ == '__main__':
    fonts = sys.argv[1]
    texts = json.load(open(os.path.join(HERE, 'texts.json'), encoding='utf8'))
    noto = {'devanagari': 'NotoSansDevanagari.ttf', 'bengali': 'NotoSansBengali.ttf', 'tamil': 'NotoSansTamil.ttf', 'telugu': 'NotoSansTelugu.ttf',
            'thai': 'NotoSansThai.ttf', 'arabic': 'NotoSansArabic.ttf', 'hebrew': 'NotoSansHebrew.ttf', 'chinese': 'NotoSansSC.otf',
            'japanese': 'NotoSansJP.otf', 'korean': 'NotoSansKR.otf', 'cyrillic': 'NotoSans.ttf', 'accented-latin': 'NotoSans.ttf'}
    shaped = ('devanagari', 'bengali', 'tamil', 'telugu', 'thai', 'arabic')
    for script_name, file in noto.items():
        # The whole font where it is small: every rule in it is then there to be read wrongly.
        build(f'{script_name}.pdf', os.path.join(fonts, file), lines(texts[script_name]),
              'plain' if script_name in shaped else 'none', whole=script_name in shaped)
    for script_name in ('devanagari', 'bengali'):
        build(f'{script_name}-no-tables.pdf', os.path.join(fonts, noto[script_name]), lines(texts[script_name]), 'no-tables')
    build('accented-latin-private-use.pdf', os.path.join(fonts, noto['accented-latin']), lines(texts['accented-latin'][:2]), 'private-use')
    # Lateef draws each Arabic letter whole, dots and all, where Noto draws the dots apart.
    lateef = os.path.join(fonts, 'Lateef-Regular.ttf')
    build('arabic-whole-letters.pdf', lateef, lines(texts['arabic']), 'plain', whole=True)
    build('arabic-complete-map.pdf', lateef, lines(texts['arabic'][1:]), 'complete')
    # Cut down to these letters, Lateef draws one of them in loose pieces.
    build('arabic-one-loose-letter.pdf', lateef, lines(texts['arabic']), 'plain')
    with tempfile.TemporaryDirectory() as folder:
        made = os.path.join(folder, 'shared.ttf')
        shared_shape_font(made)
        # Typed with the Persian letter.
        build('arabic-shared-shape.pdf', made, lines([' '.join(['\u06cc\u0628'] * 12)] * 3), 'none', whole=True)
    build('hindi-script.pdf', os.path.join(fonts, noto['devanagari']), script(), 'plain')
    build('hindi-script-two-ways.pdf', os.path.join(fonts, noto['devanagari']), script(second_way=(5, 6, 7, 10)), 'plain')
