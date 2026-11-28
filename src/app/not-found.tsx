import FourOhFour from "@/components/notfound/FourOhFour";
import SuppressAwayScreen from "@/components/SuppressAwayScreen";

/*
 * THE 404.
 *
 * Without this file Next serves its own built-in 404: unstyled white, black
 * system type, no way back. That page matters more than usual here — the
 * site moved off Webflow, so every old Webflow URL anyone has bookmarked or
 * linked lands on it.
 *
 * It wore the away screen's clock from 2026-08-30 until 2026-11-27, which
 * was the right answer while the page had no artwork of its own. It has
 * some now: Noah shot a chalk 4, a felt 0 and a clay 4, a red clay arrow
 * and his © mark, and sent two reference frames for how they sit. See
 * components/notfound/FourOhFour.tsx, which holds the measurements and his
 * brief in full.
 *
 * THE AWAY SCREEN STAYS DOWN, which is the one thing that carries over
 * unchanged. Noah, 2026-09-20: "On the 404 page, I would NOT like for the
 * 'it's time to contact Noah' page to come up over the 404 page if the user
 * isn't interacting with the site." The reason has changed — it is no
 * longer one clock covering another — but a contact screen sliding over a
 * page whose whole job is to hand someone a way back is still wrong.
 */

// The site name is appended by the root title template.
export const metadata = { title: "404" };

export default function NotFound() {
  return (
    <>
      <SuppressAwayScreen />
      <FourOhFour />
    </>
  );
}
