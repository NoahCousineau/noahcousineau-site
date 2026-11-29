/*
 * THE NEWSLETTER DEMO, IN ONE DOUBLE-CLICK.
 *
 * 2026-11-29, Noah: "Please also make the newsletter demo easily
 * accessible."
 *
 * The newsletter lives on its own branch and not on main, because main is
 * what deploys and he asked for it not to be launched yet. That is the right
 * place for it and a nuisance to look at, so this does the whole dance:
 * checks out the branch, builds it into a directory of its own, serves it,
 * opens the browser at it, and puts the branch back the moment you stop it.
 *
 * NOTHING HERE TOUCHES THE LIVE SITE. It builds and serves on this machine,
 * and the branch it builds is not the one that deploys.
 *
 * It refuses to run on a dirty tree rather than stashing for you: a script
 * that moves your uncommitted work somewhere while you are not looking is a
 * script you cannot trust with a repository.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, statSync, readdirSync } from "node:fs";
import { join } from "node:path";
import net from "node:net";

const BRANCH = "newsletter-preview";
const DIST = ".next-newsletter";
/* A PORT NOBODY ELSE IS ON. The first run of this found 3210 already taken
   by another project's dev server and died with EADDRINUSE after a
   minute-and-a-half build, which is the worst possible moment to fail. */
const freePort = async (from) => {
  for (let p = from; p < from + 30; p++) {
    const ok = await new Promise((res) => {
      const s = net.createServer();
      s.once("error", () => res(false));
      s.once("listening", () => s.close(() => res(true)));
      s.listen(p, "0.0.0.0");
    });
    if (ok) return p;
  }
  return null;
};

const say = (s) => console.log(s);
const git = (...args) =>
  spawnSync("git", args, { encoding: "utf8" }).stdout?.trim() ?? "";
const run = (cmd, args, env) =>
  spawnSync(cmd, args, { stdio: "inherit", env: { ...process.env, ...env } }).status === 0;

say("");
say("  THE NEWSLETTER DEMO");
say("  ───────────────────");

if (!git("rev-parse", "--is-inside-work-tree")) {
  say("\n  This has to run inside the site's folder. Nothing was changed.\n");
  process.exit(1);
}
if (!git("rev-parse", "--verify", BRANCH)) {
  say(`\n  There is no "${BRANCH}" branch in this clone, so there is nothing`);
  say("  to show. Nothing was changed.\n");
  process.exit(1);
}
/* tsconfig.json is excused: `next build` rewrites its `include` to add the
   build directory's generated types, so building the demo dirties it by
   itself. Leaving it out of this test stops the demo refusing to run
   because the last run of the demo touched a file. */
const dirty = spawnSync("git", ["status", "--porcelain"], { encoding: "utf8" })
  .stdout.split("\n")
  .filter((l) => l.trim() && !l.endsWith(" tsconfig.json"))
  .join("\n")
  .trim();
if (dirty) {
  say("\n  You have unsaved changes in the site folder:\n");
  say(dirty.split("\n").slice(0, 10).map((l) => "    " + l).join("\n"));
  say("\n  Commit or stash them first — this needs to switch branches, and it");
  say("  will not move your work for you. Nothing was changed.\n");
  process.exit(1);
}

spawnSync("git", ["checkout", "--quiet", "--", "tsconfig.json"]);
const wasOn = git("rev-parse", "--abbrev-ref", "HEAD");
let restored = false;
const restore = () => {
  if (restored) return;
  restored = true;
  if (wasOn && wasOn !== BRANCH) {
    spawnSync("git", ["checkout", "--quiet", wasOn], { stdio: "inherit" });
    say(`\n  Put you back on "${wasOn}".`);
  }
};
process.on("exit", restore);
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(sig, () => { restore(); process.exit(0); });
}

if (wasOn !== BRANCH) {
  say(`\n  Switching from "${wasOn}" to "${BRANCH}"...`);
  if (!run("git", ["checkout", "--quiet", BRANCH])) {
    say("\n  Could not switch branches. Nothing was changed.\n");
    process.exit(1);
  }
}

/* Rebuild only when something it is built FROM has changed. The demo is
   looked at far more often than it is edited. */
const newestUnder = (dir) => {
  let newest = 0;
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.name === "node_modules" || e.name.startsWith(".next")) continue;
      const full = join(d, e.name);
      if (e.isDirectory()) walk(full);
      else newest = Math.max(newest, statSync(full).mtimeMs);
    }
  };
  walk(dir);
  return newest;
};
const built = existsSync(join(DIST, "BUILD_ID")) ? statSync(join(DIST, "BUILD_ID")).mtimeMs : 0;
const sources = Math.max(newestUnder("src"), newestUnder("public"), statSync("package.json").mtimeMs);
if (built > sources) {
  say("\n  Already built, and nothing has changed since. Starting it up...");
} else {
  say("\n  Building it (about a minute and a half the first time)...\n");
  if (!run("npm", ["run", "build"], { NEXT_DIST_DIR: DIST })) {
    say("\n  The build failed — the demo is not running. See above.\n");
    process.exit(1);
  }
}

const PORT = await freePort(Number(process.env.PORT || 3210));
if (!PORT) {
  say("\n  Could not find a free port to serve it on. Nothing is running.\n");
  process.exit(1);
}
const URL = `http://localhost:${PORT}/newsletter`;
say(`\n  Serving it at  ${URL}`);
say("  Leave this window open while you are looking at it.");
say("  Press Control-C here when you are done.\n");

const server = spawn("npx", ["next", "start", "-p", String(PORT)], {
  stdio: "inherit",
  env: { ...process.env, NEXT_DIST_DIR: DIST },
});
server.on("exit", () => { restore(); process.exit(0); });

/* Give it a moment to bind the port, then open the page. */
setTimeout(() => spawnSync("open", [URL]), 2500);
