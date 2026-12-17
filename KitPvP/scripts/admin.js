// Stormy KitPvP - admin menu (/kitadmin). Admins: operators, or players with the "admin" tag.
import { world } from "@minecraft/server";
import {
  TAG, VERSION, WEBSITE, settings, saveSettings, DEFAULTS, isAdmin, getMoney, setMoney, setScore, fmt,
  menu, info, confirm, show, ModalFormData, toInt,
} from "./core.js";
import { setSpawn, sendToSpawn, streaks } from "./combat.js";
import { kitEditor } from "./kits.js";
import { shopEditor, priceEditor } from "./shop.js";

export async function adminMenu(player) {
  if (!isAdmin(player)) return player.sendMessage(TAG + "§cOnly admins can use this.");
  const s = settings();
  const home = () => adminMenu(player);
  await menu(player, "§l§cKitPvP Admin", `§7Version ${VERSION} - by ItzStormyDev\n§7Spawn: ${s.spawn ? `§a${Math.floor(s.spawn.x)} ${s.spawn.y} ${Math.floor(s.spawn.z)}` : "§cnot set"}`, [
    ["§aSet spawn here", "textures/items/bed_red", () => { setSpawn(player); player.sendMessage(TAG + "§aSpawn set where you are standing."); }],
    ["§eKits", "textures/items/iron_sword", () => kitEditor(player, home)],
    ["§6Shop", "textures/items/emerald", () => shopEditor(player, home)],
    ["§aSell prices", "textures/items/gold_ingot", () => priceEditor(player, home)],
    ["§bPlayers", "textures/items/book_writable", () => playersMenu(player, home)],
    ["§dSettings", "textures/items/redstone_dust", () => settingsForm(player, home)],
    ["§7Credits", undefined, () => info(player, "Credits", `§cStormy KitPvP §7v${VERSION}\n\n§fMade by §bItzStormyDev§f (Rainfall Technologies)\n§7${WEBSITE}\n§7github.com/Femboy-Stormy`)],
  ]);
}

async function settingsForm(player, back) {
  const s = settings();
  const r = await show(player, new ModalFormData().title("§dSettings")
    .textField("Server name §7(shown in chat messages)", "§cKitPvP", { defaultValue: s.serverName })
    .textField("Money symbol", "$", { defaultValue: s.currency })
    .textField("Money for new players", "50", { defaultValue: String(s.startMoney) })
    .textField("Money per kill", "25", { defaultValue: String(s.killReward) })
    .textField("Bonus every 5 kill streak", "50", { defaultValue: String(s.streakBonus) })
    .slider("Combat time (seconds, 0 = off)", 0, 60, { valueStep: 1, defaultValue: s.combatTime })
    .slider("/spawn wait (seconds)", 0, 10, { valueStep: 1, defaultValue: s.spawnDelay })
    .slider("Safe zone size around spawn (blocks, 0 = off)", 0, 64, { valueStep: 1, defaultValue: s.safeRadius })
    .toggle("Show money / kills on the action bar", { defaultValue: s.hud }));
  if (r.canceled) return back();
  const [name, cur, start, kill, bonus, combat, delay, radius, hud] = r.formValues;
  const nums = [start, kill, bonus].map(toInt);
  if (nums.some((n) => n === undefined || n < 0)) return player.sendMessage(TAG + "§cMoney amounts must be 0 or more.");
  saveSettings({
    ...s, serverName: String(name) || DEFAULTS.serverName, currency: String(cur) || "$",
    startMoney: nums[0], killReward: nums[1], streakBonus: nums[2],
    combatTime: combat, spawnDelay: delay, safeRadius: radius, hud,
  });
  player.sendMessage(TAG + "§aSettings saved.");
  await back();
}

async function playersMenu(player, back) {
  const list = world.getAllPlayers().sort((a, b) => a.name.localeCompare(b.name));
  await menu(player, "§l§bPlayers", "§7Online players:", list.map((p) => [`${p.name}\n§a${fmt(getMoney(p))}`, undefined, () => playerPage(player, p, back)]), back);
}

async function playerPage(player, target, back) {
  if (!target.isValid) return player.sendMessage(TAG + "§cThey left.");
  const again = () => playerPage(player, target, back);
  await menu(player, `§b${target.name}`, `§7Money: §a${fmt(getMoney(target))}`, [
    ["§aChange money", "textures/items/emerald", async () => {
      const r = await show(player, new ModalFormData().title(`§aMoney: ${target.name}`)
        .dropdown(`Current: ${fmt(getMoney(target))}`, ["Give", "Take", "Set to"])
        .textField("Amount", "100"));
      if (r.canceled || !target.isValid) return;
      const n = toInt(r.formValues[1]);
      if (n === undefined || n < 0) return player.sendMessage(TAG + "§cEnter 0 or more.");
      const cur = getMoney(target);
      setMoney(target, [cur + n, cur - n, n][r.formValues[0]]);
      player.sendMessage(TAG + `§a${target.name} now has ${fmt(getMoney(target))}.`);
      await again();
    }],
    ["§eSend to spawn", "textures/items/bed_red", () => { if (sendToSpawn(target)) player.sendMessage(TAG + "§aSent."); else player.sendMessage(TAG + "§cSet the spawn first."); }],
    ["§cReset kills / deaths", undefined, async () => {
      if (!(await confirm(player, "Reset Stats", `Reset ${target.name}'s kills, deaths and streak?`, "§cReset"))) return;
      setScore("kills", target, 0); setScore("deaths", target, 0); streaks.set(target.id, 0);
      player.sendMessage(TAG + "§aStats reset.");
    }],
  ], () => playersMenu(player, back));
}
