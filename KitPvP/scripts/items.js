// Stormy KitPvP - turning items into saved data and back (used by kits and the shop).
import { ItemStack, EnchantmentTypes, EquipmentSlot } from "@minecraft/server";
import { inventory, equipment } from "./core.js";

export const KIT_LORE = "§8Kit item";
export const ARMOR_SLOTS = ["Head", "Chest", "Legs", "Feet", "Offhand"];

// Saved item: { id, amount, name?, lore?, ench?: { sharpness: 2 } }
export function makeItem(data, kitItem = false) {
  const item = new ItemStack(data.id, Math.max(1, Math.min(255, data.amount ?? 1)));
  if (data.name) item.nameTag = data.name;
  const lore = [...(data.lore ?? [])];
  if (kitItem && !lore.includes(KIT_LORE)) lore.push(KIT_LORE);
  if (lore.length) try { item.setLore(lore); } catch {}
  if (data.ench) {
    const ench = item.getComponent("minecraft:enchantable");
    for (const [type, level] of Object.entries(data.ench)) {
      try {
        const t = EnchantmentTypes.get(type);
        if (t && ench) ench.addEnchantment({ type: t, level: Math.min(level, t.maxLevel) });
      } catch {}
    }
  }
  return item;
}

export function saveItem(item) {
  if (!item) return undefined;
  const data = { id: item.typeId, amount: item.amount };
  if (item.nameTag) data.name = item.nameTag;
  const lore = item.getLore().filter((l) => l !== KIT_LORE);
  if (lore.length) data.lore = lore;
  try {
    const list = item.getComponent("minecraft:enchantable")?.getEnchantments() ?? [];
    if (list.length) data.ench = Object.fromEntries(list.map((e) => [e.type.id, e.level]));
  } catch {}
  return data;
}

export function isKitItem(item) {
  try { return !!item && item.getLore().includes(KIT_LORE); } catch { return false; }
}

// Empties inventory + armor + offhand.
export function clearPlayer(player) {
  inventory(player).clearAll();
  const eq = equipment(player);
  for (const slot of ARMOR_SLOTS) try { eq.setEquipment(EquipmentSlot[slot], undefined); } catch {}
}

// Snapshot of what a player is holding/wearing, for "save my inventory as a kit".
export function snapshot(player) {
  const inv = inventory(player);
  const items = [];
  for (let i = 0; i < inv.size; i++) {
    const data = saveItem(inv.getItem(i));
    if (data) items.push({ slot: i, ...data });
  }
  const armor = {};
  const eq = equipment(player);
  for (const slot of ARMOR_SLOTS) {
    const data = saveItem(eq.getEquipment(EquipmentSlot[slot]));
    if (data) armor[slot] = data;
  }
  return { items, armor };
}
