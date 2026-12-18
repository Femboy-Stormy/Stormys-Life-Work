// Stormy CPS Check - tracker: counts clicks, works out CPS, flags players who click too fast.
// Made by ItzStormyDev (Rainfall Technologies) - https://femboystormy.me
import { world, system, Player } from "@minecraft/server";

export const NS = "cps";
export const VERSION = "0.1.0";
export const TAG = "§8[§bCPS§8]§r ";
export const BYPASS_TAG = "cpsbypass";

// ---------------------------------------------------------------- settings
export const DEFAULTS = {
  limit: 20,         // CPS above this counts as too fast
  strikes: 2,        // seconds in a row over the limit before a flag
  alerts: true,      // tell staff in chat when someone is flagged
  kick: false,       // kick flagged players
  countBlocks: true, // count clicks on blocks too, not only on players and mobs
};

let cache;
export function settings() {
  if (!cache) {
    let saved = {};
    try { saved = JSON.parse(world.getDynamicProperty(`${NS}:settings`) ?? "{}"); } catch {}
    cache = { ...DEFAULTS, ...saved };
  }
  return cache;
}
export function saveSettings(s) {
  world.setDynamicProperty(`${NS}:settings`, JSON.stringify(s));
  cache = undefined;
}

// ---------------------------------------------------------------- permissions
export function isOp(player) {
  try { if (player.playerPermissionLevel >= 2) return true; } catch {}
  try { if (player.commandPermissionLevel >= 1) return true; } catch {}
  return false;
}
export function isStaff(player) {
  return isOp(player) || player.hasTag("admin") || player.hasTag("staff");
}

// ---------------------------------------------------------------- click tracking
const clicks = new Map();   // player id -> ticks of recent clicks
const stats = new Map();    // player id -> { peak, over, flags, lastAlert }
export const showing = new Set();   // players who turned on their own CPS display
export const watching = new Map();  // staff id -> { targetId, name, until }

export function addClick(player) {
  if (!(player instanceof Player)) return;
  let list = clicks.get(player.id);
  if (!list) clicks.set(player.id, (list = []));
  list.push(system.currentTick);
  if (list.length > 200) list.splice(0, list.length - 200);
}

// CPS = clicks in the last 20 ticks (1 second).
export function cpsOf(id) {
  const list = clicks.get(id);
  if (!list) return 0;
  const from = system.currentTick - 20;
  while (list.length && list[0] <= from) list.shift();
  return list.length;
}

export function statsOf(id) {
  let s = stats.get(id);
  if (!s) stats.set(id, (s = { peak: 0, over: 0, flags: 0, lastAlert: -Infinity }));
  return s;
}

export function resetStats() { stats.clear(); }

export function forget(id) {
  clicks.delete(id);
  stats.delete(id);
  showing.delete(id);
  watching.delete(id);
}

export function color(cps) {
  if (cps > settings().limit) return "§c";
  if (cps >= 12) return "§e";
  return "§a";
}

// ---------------------------------------------------------------- flag log
const LOG_KEY = `${NS}:log`;
export function getLog() {
  try { return JSON.parse(world.getDynamicProperty(LOG_KEY) ?? "[]"); } catch { return []; }
}
export function clearLog() { world.setDynamicProperty(LOG_KEY, "[]"); }
function addLog(entry) {
  const log = getLog();
  log.unshift(entry);
  world.setDynamicProperty(LOG_KEY, JSON.stringify(log.slice(0, 30)));
}

function flag(player, cps) {
  const s = statsOf(player.id);
  const set = settings();
  s.flags++;
  addLog({ name: player.name, cps, limit: set.limit, time: new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC" });
  console.warn(`[CPS Check] ${player.name} flagged at ${cps} CPS (limit ${set.limit})`);

  // At most one alert per player every 10 seconds, so staff chat doesn't get spammed.
  if (set.alerts && system.currentTick - s.lastAlert >= 200) {
    s.lastAlert = system.currentTick;
    const msg = `${TAG}§e${player.name} §7is clicking §c${cps} CPS §7(limit ${set.limit}, flag #${s.flags}). Watch them with §b/cpsadmin§7.`;
    for (const p of world.getAllPlayers()) if (isStaff(p)) p.sendMessage(msg);
  }
  if (set.kick) {
    const name = player.name.replace(/"/g, "");
    clicks.delete(player.id); // so the same burst can't trigger a second kick
    try { world.getDimension("overworld").runCommand(`kick "${name}" Clicking too fast (${cps} CPS). Max is ${set.limit}.`); }
    catch (e) { console.warn(`[CPS Check] kick failed: ${e}`); }
  }
}

// ---------------------------------------------------------------- ticks
// Every second: update peaks and check the limit.
export function secondTick() {
  const set = settings();
  for (const player of world.getAllPlayers()) {
    const cps = cpsOf(player.id);
    const s = statsOf(player.id);
    if (cps > s.peak) s.peak = cps;
    if (player.hasTag(BYPASS_TAG)) { s.over = 0; continue; }
    if (cps > set.limit) {
      s.over++;
      if (s.over >= set.strikes) { s.over = 0; flag(player, cps); }
    } else s.over = 0;
  }
}

// Every few ticks: action bar for players showing their own CPS and for staff watching someone.
export function displayTick() {
  const now = system.currentTick;
  for (const player of world.getAllPlayers()) {
    const parts = [];
    if (showing.has(player.id)) {
      const cps = cpsOf(player.id);
      parts.push(`§7CPS: ${color(cps)}${cps}`);
    }
    const w = watching.get(player.id);
    if (w) {
      const target = world.getEntity(w.targetId);
      if (now > w.until || !(target instanceof Player)) {
        watching.delete(player.id);
        player.sendMessage(TAG + `§7Stopped watching §e${w.name}§7.`);
      } else {
        const cps = cpsOf(w.targetId);
        parts.push(`§e${w.name}§7: ${color(cps)}${cps} CPS §8| §7peak §f${statsOf(w.targetId).peak} §8| §7flags §f${statsOf(w.targetId).flags}`);
      }
    }
    if (parts.length) player.onScreenDisplay.setActionBar(parts.join("   "));
  }
}
