// Stormy KitPvP - /kit: buy kits once with money, then use them as often as the cooldown lets you.
import { system, EquipmentSlot } from "@minecraft/server";
import {
  NS, TAG, getJSON, setJSON, getPJSON, setPJSON, getMoney, addMoney, fmt, inventory, equipment,
  menu, info, confirm, show, ModalFormData, toInt, prettyName,
} from "./core.js";
import { makeItem, clearPlayer, snapshot, ARMOR_SLOTS } from "./items.js";
import { inCombat, combatLeft } from "./combat.js";

const I = (id, amount = 1, ench) => (ench ? { id: `minecraft:${id}`, amount, ench } : { id: `minecraft:${id}`, amount });
const armor = (mat, ench) => ({
  Head: I(`${mat}_helmet`, 1, ench), Chest: I(`${mat}_chestplate`, 1, ench),
  Legs: I(`${mat}_leggings`, 1, ench), Feet: I(`${mat}_boots`, 1, ench),
});

export const DEFAULT_KITS = [
  {
    id: "starter", name: "§fStarter", icon: "textures/items/iron_sword", price: 0, cooldown: 10,
    items: [I("iron_sword"), I("bow"), I("cooked_beef", 16), I("golden_apple", 1), I("arrow", 16)],
    armor: armor("iron"), effects: [],
  },
  {
    id: "archer", name: "§aArcher", icon: "textures/items/bow_standby", price: 250, cooldown: 30,
    items: [I("stone_sword"), I("bow", 1, { power: 2, punch: 1 }), I("cooked_beef", 16), I("arrow", 64)],
    armor: armor("chainmail", { protection: 1 }), effects: [{ id: "speed", amp: 0 }],
  },
  {
    id: "warrior", name: "§6Warrior", icon: "textures/items/diamond_sword", price: 500, cooldown: 30,
    items: [I("diamond_sword", 1, { sharpness: 1 }), I("cooked_beef", 16), I("golden_apple", 3)],
    armor: armor("iron", { protection: 1 }), effects: [],
  },
  {
    id: "tank", name: "§9Tank", icon: "textures/items/diamond_chestplate", price: 750, cooldown: 45,
    items: [I("iron_sword", 1, { sharpness: 1 }), I("cooked_beef", 16), I("golden_apple", 2)],
    armor: { ...armor("diamond", { protection: 2 }), Offhand: I("shield") }, effects: [{ id: "slowness", amp: 0 }],
  },
  {
    id: "assassin", name: "§5Assassin", icon: "textures/items/ender_pearl", price: 1000, cooldown: 60,
    items: [I("diamond_sword", 1, { sharpness: 2 }), I("ender_pearl", 2), I("cooked_beef", 16)],
    armor: armor("leather", { protection: 2 }), effects: [{ id: "speed", amp: 1 }],
  },
];

const KEY = `${NS}:kits`;
export const getKits = () => getJSON(KEY, DEFAULT_KITS);
export const saveKits = (kits) => setJSON(KEY, kits);

const owned = (p) => getPJSON(p, `${NS}:owned`, []);
const ownsKit = (p, kit) => kit.price <= 0 || owned(p).includes(kit.id);
const cooldowns = new Map(); // `${playerId}:${kitId}` -> time it's ready again

function cooldownLeft(p, kit) { return Math.max(0, Math.ceil(((cooldowns.get(`${p.id}:${kit.id}`) ?? 0) - Date.now()) / 1000)); }

function kitLabel(p, kit) {
  if (!ownsKit(p, kit)) return `${kit.name}\n§6Buy for ${fmt(kit.price)}`;
  const cd = cooldownLeft(p, kit);
  return cd ? `${kit.name}\n§cReady in ${cd}s` : `${kit.name}\n§a${kit.price <= 0 ? "Free" : "Owned"} - click to use`;
}

export function kitContents(kit) {
  const line = (d) => `§7- §f${d.amount > 1 ? d.amount + "x " : ""}${d.name ?? prettyName(d.id)}` +
    (d.ench ? ` §b(${Object.entries(d.ench).map(([e, l]) => `${prettyName(e)} ${l}`).join(", ")})` : "");
  const parts = [...kit.items.map(line), ...Object.values(kit.armor ?? {}).map(line)];
  for (const e of kit.effects ?? []) parts.push(`§7- §d${prettyName(e.id)} ${e.amp + 1}`);
  return parts.join("\n") || "§7(empty)";
}

export async function kitCommand(player) {
  const kits = getKits();
  await menu(player, "§l§cKits", `§7Money: §a${fmt(getMoney(player))}\n§7Pick a kit. Your inventory is replaced.`,
    kits.map((kit) => [kitLabel(player, kit), kit.icon, () => kitPage(player, kit)]));
}

async function kitPage(player, kit) {
  const have = ownsKit(player, kit);
  await menu(player, kit.name, `${kitContents(kit)}\n\n§7Cooldown: §f${kit.cooldown}s`, [
    have ? ["§aUse this kit", kit.icon, () => giveKit(player, kit)] : [`§6Buy for ${fmt(kit.price)}`, "textures/items/emerald", () => buyKit(player, kit)],
  ], () => kitCommand(player));
}

async function buyKit(player, kit) {
  if (getMoney(player) < kit.price) return player.sendMessage(TAG + `§cYou need ${fmt(kit.price)}. You have ${fmt(getMoney(player))}.`);
  if (!(await confirm(player, "§6Buy Kit", `Buy ${kit.name}§r for §a${fmt(kit.price)}§r?\nYou keep it forever.`, "§aBuy"))) return;
  if (getMoney(player) < kit.price) return;
  addMoney(player, -kit.price);
  setPJSON(player, `${NS}:owned`, [...owned(player), kit.id]);
  player.sendMessage(TAG + `§aYou bought ${kit.name}§a!`);
  try { player.playSound("random.levelup"); } catch {}
  await kitPage(player, kit);
}

export function giveKit(player, kit) {
  if (inCombat(player)) return player.sendMessage(TAG + `§cYou can't change kits in combat! (${combatLeft(player)}s)`);
  const cd = cooldownLeft(player, kit);
  if (cd) return player.sendMessage(TAG + `§cThat kit is ready in ${cd}s.`);
  clearPlayer(player);
  for (const e of player.getEffects()) try { player.removeEffect(e.typeId); } catch {}
  const inv = inventory(player);
  for (const d of kit.items) {
    const item = makeItem(d, true);
    if (d.slot !== undefined && d.slot < inv.size) inv.setItem(d.slot, item);
    else inv.addItem(item);
  }
  const eq = equipment(player);
  for (const slot of ARMOR_SLOTS) if (kit.armor?.[slot]) try { eq.setEquipment(EquipmentSlot[slot], makeItem(kit.armor[slot], true)); } catch {}
  for (const e of kit.effects ?? []) try { player.addEffect(e.id, 20000000, { amplifier: e.amp, showParticles: false }); } catch {}
  if (kit.cooldown > 0) cooldowns.set(`${player.id}:${kit.id}`, Date.now() + kit.cooldown * 1000);
  player.sendMessage(TAG + `§aYou got the ${kit.name}§a kit!`);
  try { player.playSound("armor.equip_iron"); } catch {}
}

// ---------------------------------------------------------------- admin: kit editor
export async function kitEditor(player, back) {
  const kits = getKits();
  await menu(player, "§l§cEdit Kits", "§7Make a kit by putting the items in your inventory and armor slots, then save it.", [
    ["§aNew kit from my inventory", "textures/items/book_writable", () => editKit(player, null, back)],
    ...kits.map((kit) => [`${kit.name}\n§7${kit.price <= 0 ? "Free" : fmt(kit.price)} - ${kit.cooldown}s`, kit.icon, () => kitAdminPage(player, kit, back)]),
    ["§cReset to default kits", undefined, async () => {
      if (await confirm(player, "Reset Kits", "Delete all kits and bring back the 5 default ones?", "§cReset")) {
        saveKits(DEFAULT_KITS); player.sendMessage(TAG + "§aKits reset.");
      }
    }],
  ], back);
}

async function kitAdminPage(player, kit, back) {
  const again = () => kitEditor(player, back);
  await menu(player, kit.name, kitContents(kit), [
    ["§eEdit name / price / cooldown", undefined, () => editKit(player, kit, back)],
    ["§bReplace items with my inventory", undefined, () => {
      const snap = snapshot(player);
      if (!snap.items.length && !Object.keys(snap.armor).length) return player.sendMessage(TAG + "§cYour inventory is empty.");
      updateKit({ ...kit, ...snap }); player.sendMessage(TAG + `§a${kit.name}§a now has your inventory.`);
    }],
    ["§dTry the kit", undefined, () => { cooldowns.delete(`${player.id}:${kit.id}`); giveKit(player, kit); }],
    ["§cDelete kit", undefined, async () => {
      if (!(await confirm(player, "Delete Kit", `Delete ${kit.name}§r? Players who bought it lose it.`, "§cDelete"))) return;
      saveKits(getKits().filter((k) => k.id !== kit.id)); player.sendMessage(TAG + "§aKit deleted.");
    }],
  ], again);
}

function updateKit(kit) {
  const kits = getKits();
  const i = kits.findIndex((k) => k.id === kit.id);
  if (i >= 0) kits[i] = kit; else kits.push(kit);
  saveKits(kits);
}

async function editKit(player, kit, back) {
  const isNew = !kit;
  const r = await show(player, new ModalFormData().title(isNew ? "§aNew Kit" : "§eEdit Kit")
    .textField(isNew ? "Kit name §7(your inventory + armor will be saved as the kit)" : "Kit name", "§aArcher", { defaultValue: kit?.name ?? "" })
    .textField("Price §7(0 = free)", "250", { defaultValue: String(kit?.price ?? 0) })
    .textField("Cooldown in seconds", "30", { defaultValue: String(kit?.cooldown ?? 30) })
    .textField("Icon texture §7(optional)", "textures/items/iron_sword", { defaultValue: kit?.icon ?? "" }));
  if (r.canceled) return;
  const [name, price, cooldown, icon] = r.formValues;
  if (!String(name).trim()) return player.sendMessage(TAG + "§cThe kit needs a name.");
  const p = toInt(price), c = toInt(cooldown);
  if (p === undefined || p < 0 || c === undefined || c < 0) return player.sendMessage(TAG + "§cPrice and cooldown must be 0 or more.");
  let next = { ...(kit ?? {}), name: String(name), price: p, cooldown: c, icon: String(icon).trim() || undefined };
  if (isNew) {
    const snap = snapshot(player);
    if (!snap.items.length && !Object.keys(snap.armor).length) return player.sendMessage(TAG + "§cPut the kit's items in your inventory first.");
    next = { ...next, id: `k${Date.now().toString(36)}`, effects: [], ...snap };
  }
  updateKit(next);
  player.sendMessage(TAG + `§aSaved ${next.name}§a.`);
  system.run(() => kitEditor(player, back));
}
