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
import cv2
from PIL import Image, ImageSequence

SITE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DIR = f'{SITE}/public/assets/newsletter/issues/01'

ILLU_SRC = f'{DIR}/illustration.png'
ILLU_OUT = f'{DIR}/illustration.v2.png'
WORM_SRC = f'{DIR}/Worm_Gif.gif'
WORM_OUT = f'{DIR}/Worm_Gif-dark.gif'

RED_MARGIN = 20      # r must beat g and b by this to count as the worm
BG_LEVEL = 2         # a block mean under this is just the drawing's ground
PLATEAU_STD = 40     # under this, an 8x8 block has been flattened by JPEG
DILATE = 3           # put back the stroke edge the cleared blocks took
GAMMA = 0.7          # ...and the weight


def build_illustration():
    """Invert the drawing for light mode, and repair the JPEG damage first.

    2026-12-08, second report: "On light mode it should just look like a
    normal pencil drawing on white paper. Right now there's all these
    strange tiny squares around the drawing."

    They are in the source, and inverting is what made them visible rather
    than what created them. The file is a dithered pencil drawing that has
    been through JPEG, and JPEG handles a dithered image badly: every stroke
    is ringed with 8x8 blocks that have been flattened to a plateau — some
    mid-grey, some solid white. Against the drawing's black ground they are
    a shade off black and read as nothing. On white paper they are grey and
    black squares scattered around every line.

    That the grid is real and not imagination: mean |d/dx| across column
    8k-1 is 22.75 against 8.83 everywhere else, a ratio of 2.58.

    HOW THE DAMAGE IS TOLD FROM THE DRAWING. Not by brightness — a flattened
    block can be as bright as a stroke, which is why levels and a hard
    threshold both leave the white squares untouched (measured: every
    threshold from 40 to 170 leaves them). Not by local variance either; the
    blocks sit hard against the strokes so any window straddles both. What
    separates them is that a block of real drawing is GRAIN and a damaged
    block is a PLATEAU, so the test is the block's own standard deviation:
    under 40 and not empty means the detail in it has been flattened away.
    That is 0.7% of blocks dim and 6.6% bright, and mapping them shows them
    lying in a halo along the strokes, never out in open paper and never
    forming part of the drawing. They are set back to the ground.

    REJECTED, each on the picture rather than on principle:
    - Levels / black-point lift: leaves every white square (they are bright).
    - Hard threshold: same, and it breaks the dither into confetti.
    - Per-block plateau subtraction: removes the squares and the drawing
      with them — the stroke's weight IS carried by that plateau, and the
      result was a faint ghost.
    - Bimodality (a grain block holds both near-black and near-white): only
      14% of non-background blocks qualify, so it discards the drawing.

    Clearing the blocks alone thins the drawing, because some of them sit on
    a stroke's edge and take a sliver of it with them. A 3px dilate and a
    0.7 gamma put the weight back; at the size the card actually renders
    (about 390px from 922) that lands on 19.3% ink against the original's
    24.0%, with the squares gone and the paper 81% pure white.

    The source stays untouched: this reads illustration.png and writes only
    .v2. An earlier version wrote over its input, and the second run read
    back its own output and inverted the drawing to black again.
    """
    im = Image.open(ILLU_SRC).convert('RGB')
    a = np.array(im).astype(int)
    assert (a.max(axis=2) - a.min(axis=2)).mean() < 3, 'not greyscale — inverting would shift hue'
    g = np.array(im.convert('L')).astype(np.float32)
    H, W = g.shape
    bh, bw = H // 8, W // 8

    blk = g[:bh * 8, :bw * 8].reshape(bh, 8, bw, 8).transpose(0, 2, 1, 3).reshape(bh, bw, 64)
    flat = (blk.mean(axis=2) >= BG_LEVEL) & (blk.std(axis=2) < PLATEAU_STD)
    damaged = np.zeros((H, W), bool)
    damaged[:bh * 8, :bw * 8] = np.kron(flat, np.ones((8, 8), bool))

    v = g.copy()
    v[damaged] = 0
    v = cv2.dilate(v, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (DILATE, DILATE)))
    v = 255.0 * np.power(np.clip(v, 0, 255) / 255.0, GAMMA)

    light = (255 - np.clip(v, 0, 255)).astype(np.uint8)
    out = Image.fromarray(light).convert('RGB')
    out.save(ILLU_OUT, optimize=True)
    pure = 100 * (light >= 250).mean()
    dirt = 100 * ((light < 245) & (light > 140)).mean()
    assert dirt < 2.0, f'{dirt:.2f}% of the sheet is still grey — the squares are back'
    print(f'illustration.v2.png  {W}x{H}  {os.path.getsize(ILLU_OUT)/1e3:.0f}KB  '
          f'{flat.sum()} damaged blocks cleared  paper {pure:.0f}% pure  grey {dirt:.2f}%')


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
