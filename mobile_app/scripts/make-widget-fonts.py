"""Builds the mask fonts that animate the pet widget (python3 + fonttools).

WidgetKit redraws Text(date, style: .timer) every second by itself. In these fonts only
the last digit of the timer is visible: a solid square on the listed seconds, blank otherwise.
Used as a mask, that shows or hides the second animation frame.
"""
import os
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

OUT = os.path.join(os.path.dirname(__file__), '../ios/CompanionLiveActivityExtension')
WINDOWS = [(1, 2), (1, 5), (2, 5), (3, 5), (4, 5), (1, 10), (3, 10), (4, 10), (6, 10), (7, 10)]
DIGITS = 'zero one two three four five six seven eight nine'.split()
BLANK = {' ': 'space', ':': 'colon', '-': 'hyphen', '\u2013': 'endash', '\u2014': 'emdash', '\u2212': 'minus', '.': 'period', ',': 'comma'}


def glyph(solid):
    pen = TTGlyphPen(None)
    if solid:
        pen.moveTo((0, 0))
        for point in ((0, 1000), (1000, 1000), (1000, 0)):
            pen.lineTo(point)
        pen.closePath()
    return pen.glyph()


for n, period in WINDOWS:
    name = f"PetOn{n}of{period}"
    order = ['.notdef', 'gone', *BLANK.values(), *DIGITS]
    font = FontBuilder(1000, isTTF=True)
    font.setupGlyphOrder(order)
    font.setupCharacterMap({**{ord(c): g for c, g in BLANK.items()}, **{48 + i: d for i, d in enumerate(DIGITS)}})
    font.setupGlyf({g: glyph(g in DIGITS and DIGITS.index(g) % period < n) for g in order})
    font.setupHorizontalMetrics({g: (1000 if g in DIGITS else 0, 0) for g in order})
    font.setupHorizontalHeader(ascent=1000, descent=0)
    font.setupNameTable({'familyName': name, 'styleName': 'Regular', 'psName': name, 'uniqueFontIdentifier': name, 'fullName': name, 'version': '1.0'})
    font.setupOS2(sTypoAscender=1000, sTypoDescender=0, usWinAscent=1000, usWinDescent=0)
    font.setupPost()
    d = ' '.join(DIGITS)
    rules = "sub [%s]' lookup HIDE [%s colon];" % (d, d)
    addOpenTypeFeaturesFromString(font.font, 'lookup HIDE { sub [%s] by gone; } HIDE;\nfeature ccmp { %s } ccmp;\nfeature calt { %s } calt;' % (d, rules, rules))
    font.save(os.path.join(OUT, name + '.ttf'))
