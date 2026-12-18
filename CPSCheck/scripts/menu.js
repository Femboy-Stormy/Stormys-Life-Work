// Stormy CPS Check - /cps for players, /cpsadmin menu for staff.
// Made by ItzStormyDev (Rainfall Technologies) - https://femboystormy.me
import { world, system, Player } from "@minecraft/server";
import { ActionFormData, ModalFormData, FormCancelationReason } from "@minecraft/server-ui";
import {
  TAG, VERSION, BYPASS_TAG, DEFAULTS, settings, saveSettings, isStaff,
  showing, watching, cpsOf, statsOf, color, getLog, clearLog, resetStats,
} from "./tracker.js";

const BACK = "§8< Back";
const WATCH_SECONDS = 60;

// Forms opened from chat fail with "UserBusy" while the chat screen is closing: retry for a bit.
async function show(player, form) {
  for (let i = 0; i < 40; i++) {
    const res = await form.show(player);
    if (res.cancelationReason !== FormCancelationReason.UserBusy) return res;
    await new Promise((r) => system.runTimeout(r, 5));
    if (!player.isValid) return res;
  }
  return { canceled: true };
}

async function info(player, title, body) {
  const res = await show(player, new ActionFormData().title(title).body(body).button(BACK));
  return !res.canceled;
}

// ---------------------------------------------------------------- /cps
export function cpsCommand(player) {
  if (showing.has(player.id)) {
    showing.delete(player.id);
    player.sendMessage(TAG + "§7Your CPS display is now §coff§7.");
  } else {
    showing.add(player.id);
    player.sendMessage(TAG + "§7Your CPS display is now §aon§7. It shows on your action bar. Run §b/cps§7 again to hide it.");
  }
}

// ---------------------------------------------------------------- /cpsadmin
export async function adminMenu(player) {
  if (!isStaff(player)) {
    player.sendMessage(TAG + "§cOnly staff can use this.");
    return;
  }
  const s = settings();
  const watched = watching.get(player.id);
  const rows = [
    ["§bWatch a player\n§8Live CPS on your action bar", watchMenu],
    watched && ["§cStop watching\n§8" + watched.name, () => { watching.delete(player.id); player.sendMessage(TAG + "§7Stopped watching."); }],
    ["§eAll players\n§8CPS now, peak and flags", playersList],
    [`§6Recent flags\n§8${getLog().length} saved`, flagLog],
    ["§7Settings\n§8Limit, alerts, kick", settingsForm],
  ].filter(Boolean);
  const form = new ActionFormData()
    .title("§bCPS Check")
    .body(`§7Limit: §f${s.limit} CPS §7for §f${s.strikes}s\n§7Alerts: ${s.alerts ? "§aon" : "§coff"}  §7Auto-kick: ${s.kick ? "§aon" : "§coff"}\n§8v${VERSION} by ItzStormyDev`);
  for (const [label] of rows) form.button(label);
  const res = await show(player, form);
  if (res.canceled) return;
  await rows[res.selection]?.[1](player);
}

function others(player) {
  return world.getAllPlayers().filter((p) => p.id !== player.id);
}

async function watchMenu(player) {
  const list = others(player);
  if (!list.length) {
    if (await info(player, "§bWatch a player", "§7Nobody else is online.")) return adminMenu(player);
    return;
  }
  const form = new ActionFormData().title("§bWatch a player").body(`§7Pick a player. Their CPS shows on your action bar for ${WATCH_SECONDS} seconds.`);
  for (const p of list) {
    const cps = cpsOf(p.id);
    form.button(`${p.name}\n${color(cps)}${cps} CPS §8| peak ${statsOf(p.id).peak}`);
  }
  form.button(BACK);
  const res = await show(player, form);
  if (res.canceled) return;
  if (res.selection === list.length) return adminMenu(player);
  const target = list[res.selection];
  if (!target?.isValid) return player.sendMessage(TAG + "§cThat player left.");
  watching.set(player.id, { targetId: target.id, name: target.name, until: system.currentTick + WATCH_SECONDS * 20 });
  player.sendMessage(TAG + `§7Watching §e${target.name}§7 for ${WATCH_SECONDS}s. Tip: stand where you can see them fighting.`);
}

async function playersList(player) {
  const lines = world.getAllPlayers()
    .map((p) => ({ p, cps: cpsOf(p.id), st: statsOf(p.id) }))
    .sort((a, b) => b.st.peak - a.st.peak)
    .map(({ p, cps, st }) => `§f${p.name}${p.hasTag(BYPASS_TAG) ? " §8(bypass)" : ""}\n  §7now ${color(cps)}${cps} §7peak ${color(st.peak)}${st.peak} §7flags §f${st.flags}`);
  const body = (lines.join("\n") || "§7Nobody online.") + "\n\n§8Peaks and flags reset when the world restarts.";
  const form = new ActionFormData().title("§eAll players").body(body).button("§cReset peaks and flags").button(BACK);
  const res = await show(player, form);
  if (res.canceled) return;
  if (res.selection === 0) {
    resetStats();
    player.sendMessage(TAG + "§7Peaks and flags reset.");
  }
  return adminMenu(player);
}

async function flagLog(player) {
  const log = getLog();
  const body = log.length
    ? log.map((e) => `§e${e.name} §c${e.cps} CPS §8(limit ${e.limit})\n  §8${e.time}`).join("\n")
    : "§7No flags yet.";
  const form = new ActionFormData().title("§6Recent flags").body(body).button("§cClear log").button(BACK);
  const res = await show(player, form);
  if (res.canceled) return;
  if (res.selection === 0) {
    clearLog();
    player.sendMessage(TAG + "§7Flag log cleared.");
  }
  return adminMenu(player);
}

async function settingsForm(player) {
  const s = settings();
  const res = await show(player, new ModalFormData()
    .title("§7CPS settings")
    .slider("CPS limit §7(above this is too fast)", 8, 40, { valueStep: 1, defaultValue: s.limit })
    .slider("Seconds over the limit before a flag", 1, 5, { valueStep: 1, defaultValue: s.strikes })
    .toggle("Alert staff in chat", { defaultValue: s.alerts })
    .toggle("Kick flagged players", { defaultValue: s.kick })
    .toggle("Count clicks on blocks too", { defaultValue: s.countBlocks })
    .toggle("§cReset to defaults", { defaultValue: false }));
  if (res.canceled) return;
  const [limit, strikes, alerts, kick, countBlocks, reset] = res.formValues;
  saveSettings(reset ? { ...DEFAULTS } : { limit, strikes, alerts, kick, countBlocks });
  player.sendMessage(TAG + "§aSettings saved.");
  return adminMenu(player);
}
