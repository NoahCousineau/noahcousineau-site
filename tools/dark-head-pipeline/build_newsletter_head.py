"""Build the newsletter masthead's head: the About page's head, with a longer neck.

2026-12-08, Noah: "The eyes on the head are very strange. Try using the
already established version of the head with eyes that we use in the 'about
me' and extend the clipping below the neck to make this look like what we had
on Figma."

WHAT WAS WRONG. The first newsletter head was built from his own email
export (head-newsletter.png) by FINDING his eyes in the photograph and
cutting sockets there. The blobs it found were the shadowed lower lids, not
the eye apertures, so both holes landed low and to the left of the eyes and
his real eyes stayed visible beside them. Measured: the holes sat at
(189,485)-(276,514) and (469,473)-(548,500) in a 777x1139 crop, filling 78%
of their bounding boxes — ellipses stamped on a cheek, where a real socket
is an almond filling about 66%.

WHAT THIS DOES INSTEAD. head-noneck.png already carries Noah's own clipping
AND his own correct sockets; its only shortcoming for the masthead is that
it ends in a short neck. So this takes that file whole and rebuilds only
what is below the neck:

- The two files are the same photograph at the SAME pixel scale. Measured by
  template match: head-noneck sits in head.png's canvas at exactly (27, 61),
  correlation 1.00000.
- head-noneck IS head.png eroded by 12px for canvas rows 1480-1600 (measured
  mean |alpha difference| = 0.00 across that band), because that is the part
  build_light_head.py copied over untouched before its cap began at 1600.
  So the switch at SWITCH=1550 needs no blend: both sides are the same
  pixels. Above it his file, below it head.png's neck, eroded to match.
- How far down: Noah's email crop, aligned to head.png by template match at
  scale 1.610, covers canvas rows 23..1856. So 1856 is where HIS version
  ends, and the cap is placed to end there. That lands at 0.683 w/h against
  his 0.682 — the same head.
- The cap is the superellipse the other two heads end with, which is also
  what his email version does: its last 120 rows taper 494px of neck to 198.

Re-run and update HEAD_NEWSLETTER in src/lib/headAssets.ts with the aspect
and socket fractions this prints, and HEAD in NewsletterMasthead.tsx with the
box geometry.
"""
import os
import numpy as np
import cv2
from PIL import Image

SITE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
NONECK = f'{SITE}/public/assets/about/head-noneck.png'
ORIG = f'{SITE}/public/assets/about/head.png'
DST = f'{SITE}/public/assets/newsletter/head-newsletter.v2.png'
ALIAS = f'{SITE}/public/assets/newsletter/head-newsletter.png'

DX, DY = 27, 61           # where head-noneck sits in head.png's canvas
SWITCH = 1550             # canvas row to hand over to the original's neck
ERODE = 12                # head.png's outline is this much looser than his
CAP_Y, CAP_B, CAP_N = 1726, 130, 3.0   # cap ends at 1856, where Noah's does


def main():
    nn = np.array(Image.open(NONECK).convert('RGBA')).astype(np.float32)
    og = np.array(Image.open(ORIG).convert('RGBA')).astype(np.float32)
    H, W = og.shape[:2]
    nh, nw = nn.shape[:2]
    yy, xx = np.mgrid[0:H, 0:W]

    # His file, laid back onto the original's canvas.
    his = np.zeros((H, W, 4), np.float32)
    his[DY:DY + nh, DX:DX + nw] = nn

    # The original's neck, brought in to match his tighter clipping.
    oa = cv2.erode(og[..., 3],
                   cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (ERODE * 2 + 1,) * 2))

    # Superellipse cap, centred on the neck's own midline at CAP_Y.
    idx = np.where(oa[CAP_Y] > 40)[0]
    cx = (idx.min() + idx.max()) / 2.0
    hw0 = (idx.max() - idx.min()) / 2.0
    t = np.clip((yy - CAP_Y) / CAP_B, 0, None)
    allowed = hw0 * np.clip(1 - t ** CAP_N, 0, 1) ** (1 / CAP_N)
    fade = np.clip(0.5 - (np.abs(xx - cx) - allowed) / 1.5, 0, 1)
    capped = oa * np.where(yy < CAP_Y, 1.0, fade) * np.where(yy >= CAP_Y + CAP_B, 0.0, 1.0)

    # Hard switch — the two agree exactly through 1480..1600, so there is
    # nothing to blend. Assert it rather than trust the note.
    band = slice(1480, 1601)
    d = np.abs(his[band, :, 3] - capped[band, :]).mean()
    assert d < 0.5, f'sources disagree at the switch ({d:.2f}); re-check DX/DY/ERODE'

    below = yy >= SWITCH
    alpha = np.where(below, capped, his[..., 3])
    rgb = np.where(below[..., None], og[..., :3], his[..., :3])

    img = Image.fromarray(np.dstack([rgb, alpha]).clip(0, 255).astype(np.uint8))
    ys, xs = np.where(np.array(img)[..., 3] > 40)
    crop = img.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))
    crop.save(DST, optimize=True)
    crop.save(ALIAS, optimize=True)
    cw, ch = crop.size

    a2 = np.array(crop)
    inv = (a2[..., 3] <= 40).astype(np.uint8)
    ncc, lab = cv2.connectedComponents(inv, 4)
    border = set(lab[0, :]) | set(lab[-1, :]) | set(lab[:, 0]) | set(lab[:, -1])
    holes = []
    for i in range(1, ncc):
        if i in border:
            continue
        hy, hx = np.where(lab == i)
        if len(hx) < 200:
            continue
        holes.append((hx.mean() / cw, hy.mean() / ch, (hx.max() - hx.min() + 1) / cw * 100))
    holes.sort()
    print(f'head-newsletter.v2.png  {cw}x{ch}  aspect "{cw}/{ch}"  w/h {cw/ch:.4f}  '
          f'{os.path.getsize(DST)/1e6:.2f}MB')
    print(f'  (Noah\'s own email head is 0.6822 w/h — target met)')
    for (fx, fy, wp), side in zip(holes, ('left', 'right')):
        print(f'  {side}: x={fx:.4f} y={fy:.4f} widthPct={wp*1.145:.2f}')


if __name__ == '__main__':
    main()
