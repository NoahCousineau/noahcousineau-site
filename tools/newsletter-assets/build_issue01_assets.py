"""Two issue-01 artworks that were drawn for a black page, rebuilt for both.

2026-12-08, Noah:
  "The drawing used on the site is coming out strange. On light mode, make
   this have a white background. On dark mode, inverse it."
  "I want the worm to crawl on a white line when in darkmode on the actual
   story."

Both are the same underlying problem: artwork authored light-on-black, shown
on a site that is black OR white depending on the reader.

ILLUSTRATION (the issue card on /newsletter). Noah's pencil drawing arrived
as white lines on a solid black ground — measured pure greyscale (per-pixel
channel spread 0.00) with a pure black border, so it inverts cleanly with no
hue to protect. The site's own `.invert-on-dark` utility then does the rest:
this writes the LIGHT form (black on white) and the page inverts it back for
dark mode, which is one asset and no swap. That is the opposite of what was
shipped — the card showed the black original in both themes, which on a
white page is a black box.

THE WORM (the sign-off on the article). The worm is red and crawls along a
black rule, and on a black page the rule simply is not there. Inverting the
whole GIF was tried in an earlier round and rejected because it turned the
worm cyan — so this inverts ONLY the rule. A pixel belongs to the worm if it
is reddish (r at least 20 above both g and b); everything else opaque is the
rule and its anti-aliased edge, and gets its luminance flipped, so near-black
becomes near-white and the soft edge stays soft. The worm's own pixels are
copied across untouched, which is checkable and is checked below: the script
fails if any reddish pixel moves.

GIF transparency is 1-bit, so the index of the transparent colour has to
survive the rewrite; frames are composed onto a full canvas first (the
source is an optimised GIF whose later frames are partial) and written back
with a palette that reserves one slot for it.
"""
import os
import numpy as np
from PIL import Image, ImageSequence

SITE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DIR = f'{SITE}/public/assets/newsletter/issues/01'

ILLU_SRC = f'{DIR}/illustration.png'
ILLU_OUT = f'{DIR}/illustration.v2.png'
WORM_SRC = f'{DIR}/Worm_Gif.gif'
WORM_OUT = f'{DIR}/Worm_Gif-dark.gif'

RED_MARGIN = 20   # r must beat g and b by this to count as the worm


def build_illustration():
    im = Image.open(ILLU_SRC).convert('RGB')
    a = np.array(im).astype(int)
    assert (a.max(axis=2) - a.min(axis=2)).mean() < 3, 'not greyscale — inverting would shift hue'
    out = Image.fromarray((255 - a).astype(np.uint8))
    out.save(ILLU_OUT, optimize=True)
    # NOTE: illustration.png is Noah's own artwork and this script never
    # writes to it. An earlier version did, to keep the old URL current, and
    # the second run read back its own output and inverted the drawing to
    # black again — the script has to be re-runnable, so the source stays
    # the source and only .v2 is generated.
    L = np.array(out.convert('L'))
    print(f'illustration.v2.png  {out.size[0]}x{out.size[1]}  '
          f'{os.path.getsize(ILLU_OUT)/1e3:.0f}KB  '
          f'border luminance now {L[0].mean():.0f} (was 0)')


def build_worm():
    """Recolour the rule, leave the worm, and keep the file roughly its own size.

    The first attempt quantised each frame on its own and came out 3.7MB
    against the source's 778KB — not the recolouring's fault but the
    encoder's: 255-entry local palettes force 8-bit LZW codes where the
    source gets away with 2, and nothing can be stored as a delta when
    consecutive frames do not share a palette. There are only 233 distinct
    colours in the whole animation, so ONE exact global palette holds every
    one of them with no loss, and frames that share a palette can be written
    as the rectangle that changed.
    """
    src = Image.open(WORM_SRC)
    W, H = src.size

    # NOT composited onto a running canvas. Seeking a GIF frame in PIL
    # already applies that frame's disposal and hands back the finished
    # picture, so compositing it again onto an accumulating canvas stacks
    # every frame that came before — which is exactly what the first version
    # did, and the worm dragged a comet tail of its past selves behind it.
    composed, durations = [], []
    moved = 0
    for f in ImageSequence.Iterator(src):
        a = np.array(f.convert('RGBA')).astype(int)
        rgb, al = a[..., :3], a[..., 3]
        r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
        worm = (r >= g + RED_MARGIN) & (r >= b + RED_MARGIN)
        rule = (al > 0) & ~worm
        new = rgb.copy()
        new[rule] = 255 - rgb[rule]
        moved += int((new[worm] != rgb[worm]).sum())
        composed.append(np.dstack([new, al]).astype(np.uint8))
        durations.append(f.info.get('duration', 60))
    assert moved == 0, f'{moved} worm channel values changed — the red mask is wrong'

    # One exact palette for the lot; index 0 is reserved for transparency.
    opaque = np.concatenate([fr[fr[..., 3] > 0][:, :3] for fr in composed])
    colours = np.unique(opaque, axis=0)
    assert len(colours) <= 255, f'{len(colours)} colours — too many for one exact table'
    lut = {tuple(c): i + 1 for i, c in enumerate(colours)}
    palette = [0, 0, 0] + [int(v) for c in colours for v in c]
    palette += [0] * (768 - len(palette))

    frames = []
    for fr in composed:
        idx = np.zeros(fr.shape[:2], np.uint8)
        op = fr[..., 3] > 0
        flat = fr[..., :3][op]
        idx[op] = [lut[tuple(c)] for c in flat]
        p_im = Image.fromarray(idx, mode='P')
        p_im.putpalette(palette)
        frames.append(p_im)

    # disposal=2, "clear the frame before the next one". The worm has to
    # erase itself as it crawls, and only a disposal that restores the
    # background can do that; disposal=1 leaves 121 of the 122 frames wrong,
    # which the read-back below catches. It costs nothing here — the output
    # weighs the same 778KB as the source. (An earlier round of this read
    # 3.7MB and blamed the disposal method; the real cause was the frame
    # accumulation fixed above, which had quadrupled the ink in every frame.)
    frames[0].save(WORM_OUT, save_all=True, append_images=frames[1:], loop=0,
                   duration=durations, transparency=0, disposal=2, optimize=True)

    # Read it back and prove every frame still shows what it should.
    check = Image.open(WORM_OUT)
    bad = 0
    for i, f in enumerate(ImageSequence.Iterator(check)):
        got = np.array(f.convert('RGBA'))
        want = composed[i]
        same_rgb = (got[..., :3] == want[..., :3]) | (want[..., 3:4] == 0)
        if not same_rgb.all() or not (((got[..., 3] > 0) == (want[..., 3] > 0)).all()):
            bad += 1
    assert bad == 0, f'{bad} frames do not round-trip'
    # And the ink must weigh what the source's does, frame for frame — the
    # round-trip above only proves the file says what this script meant, not
    # that this script read the source correctly.
    ref = Image.open(WORM_SRC)
    for i, f in enumerate(ImageSequence.Iterator(ref)):
        want = int((np.array(f.convert('RGBA'))[..., 3] > 0).sum())
        got = int((composed[i][..., 3] > 0).sum())
        assert want == got, f'frame {i}: {got} opaque px against the source\'s {want}'
    print(f'Worm_Gif-dark.gif  {W}x{H}  {len(frames)} frames  {len(colours)} colours  '
          f'{os.path.getsize(WORM_OUT)/1e3:.0f}KB (source {os.path.getsize(WORM_SRC)/1e3:.0f}KB) '
          f'— {bad} frames wrong')


if __name__ == '__main__':
    build_illustration()
    build_worm()
