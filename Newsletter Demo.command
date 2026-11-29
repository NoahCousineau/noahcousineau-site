#!/bin/bash
#
# DOUBLE-CLICK THIS FILE TO LOOK AT THE NEWSLETTER DEMO.
#
# It builds the newsletter pages, serves them on this machine, and opens them
# in your browser. Nothing goes near the live site — the newsletter is on its
# own branch and the live site does not have it.
#
# Press Control-C in the window it opens when you are done, and it will put
# the folder back on the branch you were on.
#
# You can drag this file to your Dock or Desktop and use it from there — a
# Mac shortcut keeps pointing at the original, so it will still work.

# Run from the folder this file lives in, no matter where it was launched from.
cd "$(dirname "$0")" || exit 1

clear
node tools/newsletter-demo.mjs
STATUS=$?

echo
if [ $STATUS -ne 0 ]; then
  echo "The demo is not running. You can close this window."
  echo
  read -r -p "Press Return to close. "
fi
