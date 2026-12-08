"""The issue-01 sign-off worm, rebuilt so its rule survives dark mode.

2026-12-08, Noah: "I want the worm to crawl on a white line when in
darkmode on the actual story."

The worm is red and crawls along a black rule, and on a black page the rule
is simply not there. Inverting the whole GIF was tried in an earlier round
and rejected because it turned the worm cyan, so this inverts ONLY the rule.

THIS SCRIPT USED TO REPAIR THE ISSUE ILLUSTRATION TOO, and does not any
more. That drawing arrived as a dithered white-on-black JPEG, and inverting
it for light mode exposed the compressor's 8x8 blocks as grey and black
squares around every stroke; a good deal of work went into telling a
flattened block from real pencil grain and clearing the former. Noah's
answer, 2026-12-08, was the right one: "You're messing with the drawing in
strange ways, just use this one," and he sent the clean original — black on
white, no compression grid (the column-8k edge-energy ratio that read 2.58
on the damaged file reads 1.01 on this one), 85% pure paper. It is copied
into the repo untouched as illustration.v3.png and the page inverts it for
dark mode with the site's own utility. No code should ever process it. The
repair is in the history if a future file ever arrives as damaged.
"""
import os
import numpy as np
from PIL import Image, ImageSequence

SITE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DIR = f'{SITE}/public/assets/newsletter/issues/01'

WORM_SRC = f'{DIR}/Worm_Gif.gif'
WORM_OUT = f'{DIR}/Worm_Gif-dark.gif'

RED_MARGIN = 20      # r must beat g and b by this to count as the worm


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
    build_worm()
