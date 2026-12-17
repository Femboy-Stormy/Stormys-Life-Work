// Stormy KitPvP - core: storage, settings, money, permissions, form helpers.
// Made by ItzStormyDev (Rainfall Technologies) - https://femboystormy.me
import { world, system, Player } from "@minecraft/server";
import { ActionFormData, ModalFormData, MessageFormData, FormCancelationReason } from "@minecraft/server-ui";

export const NS = "kitpvp";
export const VERSION = "0.1.0";
export const WEBSITE = "femboystormy.me";

// ---------------------------------------------------------------- storage
export function getJSON(key, fallback) {
  try {
    const raw = world.getDynamicProperty(key);
    if (typeof raw === "string") return JSON.parse(raw);
  } catch {}
  return fallback;
}
export function setJSON(key, value) {
  const s = JSON.stringify(value);
  if (s.length > 32000) throw new Error(`Too much data to save in ${key}.`);
  world.setDynamicProperty(key, s);
}
export function getPJSON(player, key, fallback) {
  try {
    const raw = player.getDynamicProperty(key);
    if (typeof raw === "string") return JSON.parse(raw);
  } catch {}
  return fallback;
}
export function setPJSON(player, key, value) { player.setDynamicProperty(key, JSON.stringify(value)); }

// ---------------------------------------------------------------- settings
export const DEFAULTS = {
  serverName: "§cKitPvP",
  currency: "$",
  startMoney: 50,
  killReward: 25,      // money for a kill
  streakBonus: 50,     // extra money every 5 kills in a row
  combatTime: 15,      // seconds you stay in combat after PvP
  spawnDelay: 3,       // seconds to stand still for /spawn
  safeRadius: 12,      // blocks around spawn where PvP is off (0 = off)
  hud: true,           // money / kills / streak on the action bar
  spawn: null,         // { x, y, z, dim, rx, ry }
};

let cache = null;
export let TAG = "§8[§cKitPvP§8]§r ";
export function settings() {
  if (!cache) {
    cache = { ...DEFAULTS, ...getJSON(`${NS}:settings`, {}) };
    TAG = `§8[§r${cache.serverName}§8]§r `;
  }
  return cache;
}
export function saveSettings(s) { setJSON(`${NS}:settings`, s); cache = null; settings(); }

// ---------------------------------------------------------------- permissions
export function isOp(player) {
  try { if (player.playerPermissionLevel >= 2) return true; } catch {}
  try { if (player.commandPermissionLevel >= 1) return true; } catch {}
  return false;
}
export function isAdmin(player) { return isOp(player) || player.hasTag("admin") || player.hasTag("staff"); }

// ---------------------------------------------------------------- scoreboards + money
export const BOARDS = { money: "§aMoney", kills: "§cKills", deaths: "§7Deaths" };
export function objective(id) {
  return world.scoreboard.getObjective(id) ?? world.scoreboard.addObjective(id, BOARDS[id] ?? id);
}
export function scoreOf(id, player) {
  try { return world.scoreboard.getObjective(id)?.getScore(player) ?? 0; } catch { return 0; }
}
export function setScore(id, player, n) {
  try { objective(id).setScore(player, Math.max(0, Math.min(2147483647, Math.floor(n)))); } catch {}
}
export function addScore(id, player, n) { setScore(id, player, scoreOf(id, player) + n); }
export const getMoney = (p) => scoreOf("money", p);
export const setMoney = (p, n) => setScore("money", p, n);
export const addMoney = (p, n) => addScore("money", p, n);
export function fmt(n) { return settings().currency + Math.floor(n).toLocaleString("en-US"); }

export const prettyName = (id) => id.replace(/^minecraft:/, "").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

// ---------------------------------------------------------------- players
export function playerFrom(origin) {
  const e = origin.sourceEntity ?? origin.initiator;
  return e instanceof Player ? e : undefined;
}
export const inventory = (p) => p.getComponent("minecraft:inventory").container;
export const equipment = (p) => p.getComponent("minecraft:equippable");

// ---------------------------------------------------------------- forms
// Forms opened from chat fail with "UserBusy" while the chat screen is closing: retry for a bit.
export async function show(player, form) {
  for (let i = 0; i < 40; i++) {
    const res = await form.show(player);
    if (res.cancelationReason !== FormCancelationReason.UserBusy) return res;
    await new Promise((r) => system.runTimeout(r, 5));
    if (!player.isValid) return res;
  }
  return { canceled: true };
}

export const BACK = "§8< Back";

// ActionForm from [label, icon, handler] rows. Falsy rows are skipped.
export async function menu(player, title, body, rows, back) {
  rows = rows.filter(Boolean);
  const form = new ActionFormData().title(title).body(body);
  for (const [label, icon] of rows) icon ? form.button(label, icon) : form.button(label);
  if (back) form.button(BACK);
  const res = await show(player, form);
  if (res.canceled) return;
  if (back && res.selection === rows.length) return back();
  const row = rows[res.selection];
  if (row) return row[2]();
}

export async function info(player, title, body) {
  await show(player, new ActionFormData().title(title).body(body).button(BACK));
}

export async function confirm(player, title, body, yes = "§aConfirm") {
  const r = await show(player, new MessageFormData().title(title).body(body).button1("§cCancel").button2(yes));
  return r.selection === 1;
}

export function toInt(v) {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? n : undefined;
}

export { ActionFormData, ModalFormData, MessageFormData };
