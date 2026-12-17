// Stormy KitPvP - combat tag, kill rewards, combat logging, /spawn and the safe zone at spawn.
import { world, system, Player } from "@minecraft/server";
import { NS, TAG, settings, saveSettings, addScore, scoreOf, addMoney, fmt } from "./core.js";
import { clearPlayer } from "./items.js";

// ---------------------------------------------------------------- combat tag
const tagged = new Map();       // playerId -> time the tag ends
const lastHit = new Map();      // playerId -> { id, name, until } of whoever hit them last
export const streaks = new Map();

export function inCombat(p) { return (tagged.get(p.id) ?? 0) > Date.now(); }
export function combatLeft(p) { return Math.max(0, Math.ceil(((tagged.get(p.id) ?? 0) - Date.now()) / 1000)); }

export function onHit(victim, attacker) {
  const time = settings().combatTime;
  if (time <= 0) return;
  const until = Date.now() + time * 1000;
  for (const p of [victim, attacker]) {
    if (!inCombat(p)) p.sendMessage(TAG + `§cYou are in combat! Don't log out for ${time}s.`);
    tagged.set(p.id, until);
  }
  lastHit.set(victim.id, { id: attacker.id, name: attacker.name, until });
}

function killerOf(dead, damageSource) {
  const direct = damageSource?.damagingEntity;
  if (direct instanceof Player && direct.id !== dead.id) return direct;
  // Died to fall damage, lava, etc. while in a fight: the last player who hit them gets the kill.
  const hit = lastHit.get(dead.id);
  if (hit && hit.until > Date.now()) return world.getAllPlayers().find((p) => p.id === hit.id);
  return undefined;
}

export function rewardKill(killer, deadName) {
  const s = settings();
  addScore("kills", killer, 1);
  const streak = (streaks.get(killer.id) ?? 0) + 1;
  streaks.set(killer.id, streak);
  let reward = s.killReward;
  if (streak % 5 === 0) {
    reward += s.streakBonus;
    world.sendMessage(TAG + `§6${killer.name} §eis on a §6${streak} kill streak§e!`);
  }
  addMoney(killer, reward);
  killer.sendMessage(TAG + `§aYou killed §f${deadName}§a! §7(+${fmt(reward)})`);
  try { killer.addEffect("regeneration", 100, { amplifier: 1, showParticles: false }); } catch {}
  try { killer.playSound("random.levelup"); } catch {}
}

export function onDeath(dead, damageSource) {
  addScore("deaths", dead, 1);
  const lost = streaks.get(dead.id) ?? 0;
  streaks.set(dead.id, 0);
  tagged.delete(dead.id);
  const killer = killerOf(dead, damageSource);
  lastHit.delete(dead.id);
  if (killer) {
    tagged.delete(killer.id);
    rewardKill(killer, dead.name);
    if (lost >= 5) world.sendMessage(TAG + `§6${killer.name} §eended §6${dead.name}§e's ${lost} kill streak!`);
  }
}

// Leaving while in combat: they lose their items and the death counts when they come back.
export function onLeave(playerId) {
  if ((tagged.get(playerId) ?? 0) > Date.now()) {
    const hit = lastHit.get(playerId);
    world.setDynamicProperty(`${NS}:clog:${playerId}`, hit?.id ?? "none");
    world.sendMessage(TAG + "§cSomeone logged out in combat!");
    if (hit) {
      const killer = world.getAllPlayers().find((p) => p.id === hit.id);
      if (killer) { tagged.delete(killer.id); rewardKill(killer, "a combat logger"); }
    }
  }
  tagged.delete(playerId);
  lastHit.delete(playerId);
  streaks.delete(playerId);
  pending.delete(playerId);
}

export function punishCombatLog(player) {
  const key = `${NS}:clog:${player.id}`;
  if (world.getDynamicProperty(key) === undefined) return;
  world.setDynamicProperty(key, undefined);
  clearPlayer(player);
  addScore("deaths", player, 1);
  world.sendMessage(TAG + `§c${player.name} logged out in combat and lost their items.`);
  player.sendMessage(TAG + "§cYou left during a fight, so you lost your items. Don't combat log!");
  sendToSpawn(player);
}

// ---------------------------------------------------------------- spawn
export function setSpawn(player) {
  const s = settings();
  const { x, y, z } = player.location;
  const rot = player.getRotation();
  s.spawn = { x: Math.floor(x) + 0.5, y: Math.floor(y), z: Math.floor(z) + 0.5, dim: player.dimension.id, rx: rot.x, ry: rot.y };
  saveSettings(s);
}

export function sendToSpawn(player) {
  const sp = settings().spawn;
  if (!sp) return false;
  try {
    player.teleport({ x: sp.x, y: sp.y, z: sp.z }, { dimension: world.getDimension(sp.dim), rotation: { x: sp.rx, y: sp.ry } });
    return true;
  } catch { return false; }
}

const pending = new Map(); // playerId -> { at: location, left: seconds }
export function spawnCommand(player) {
  if (!settings().spawn) return player.sendMessage(TAG + "§cThe spawn hasn't been set yet. Ask an admin.");
  if (inCombat(player)) return player.sendMessage(TAG + `§cYou can't go to spawn in combat! (${combatLeft(player)}s)`);
  const delay = settings().spawnDelay;
  if (delay <= 0 || inSafeZone(player)) { sendToSpawn(player); return player.sendMessage(TAG + "§aTeleported to spawn."); }
  pending.set(player.id, { at: { ...player.location }, left: delay });
  player.sendMessage(TAG + `§eTeleporting in ${delay}s. Don't move!`);
}

function spawnTick(player) {
  const p = pending.get(player.id);
  if (!p) return;
  const l = player.location;
  if (Math.abs(l.x - p.at.x) > 0.6 || Math.abs(l.z - p.at.z) > 0.6 || Math.abs(l.y - p.at.y) > 1.5 || inCombat(player)) {
    pending.delete(player.id);
    return player.sendMessage(TAG + "§cTeleport cancelled.");
  }
  p.left--;
  if (p.left > 0) return player.onScreenDisplay.setActionBar(`§eTeleporting in §6${p.left}s`);
  pending.delete(player.id);
  sendToSpawn(player);
  player.sendMessage(TAG + "§aTeleported to spawn.");
}

// ---------------------------------------------------------------- safe zone
export function inSafeZone(player) {
  const s = settings();
  if (!s.spawn || s.safeRadius <= 0 || player.dimension.id !== s.spawn.dim) return false;
  const l = player.location;
  return (l.x - s.spawn.x) ** 2 + (l.z - s.spawn.z) ** 2 <= s.safeRadius ** 2;
}

// Players at spawn can't be hurt and can't hurt anyone. Anyone still in combat isn't protected.
function protect(player) {
  if (!inSafeZone(player) || inCombat(player)) return;
  try {
    player.addEffect("resistance", 30, { amplifier: 4, showParticles: false });
    player.addEffect("weakness", 30, { amplifier: 10, showParticles: false });
    player.addEffect("saturation", 30, { amplifier: 0, showParticles: false });
  } catch {}
}

// ---------------------------------------------------------------- every second
export function secondTick() {
  const s = settings();
  for (const player of world.getAllPlayers()) {
    try {

      if (pending.has(player.id)) { spawnTick(player); continue; }
      if (inCombat(player)) player.onScreenDisplay.setActionBar(`§c§lCOMBAT §r§c${combatLeft(player)}s`);
      else if (s.hud) {
        const safe = inSafeZone(player) ? "§a[SAFE] " : "";
        player.onScreenDisplay.setActionBar(`${safe}§a${fmt(scoreOf("money", player))} §8| §cKills §f${scoreOf("kills", player)} §8| §6Streak §f${streaks.get(player.id) ?? 0}`);
      }
    } catch {}
  }
}

// Ten times a second, so players walking into spawn are protected right away.
export function fastTick() {
  for (const player of world.getAllPlayers()) try { protect(player); } catch {}
}
