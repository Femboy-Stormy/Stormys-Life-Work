// Stormy KitPvP - /shop (buy items) and /sell (sell items for money).
import {
  NS, TAG, getJSON, setJSON, getMoney, addMoney, fmt, inventory, prettyName,
  menu, info, confirm, show, ModalFormData, toInt,
} from "./core.js";
import { makeItem, saveItem, isKitItem } from "./items.js";

// ---------------------------------------------------------------- shop
const S = (id, amount, price, icon) => ({ id: `minecraft:${id}`, amount, price, icon: icon && `textures/items/${icon}` });
export const DEFAULT_SHOP = [
  S("golden_apple", 1, 50, "apple_golden"),
  S("ender_pearl", 1, 75, "ender_pearl"),
  S("arrow", 32, 20, "arrow"),
  S("cooked_beef", 16, 15, "beef_cooked"),
  { ...S("web", 4, 40), icon: "textures/blocks/web" },
  S("totem_of_undying", 1, 500, "totem"),
  S("enchanted_golden_apple", 1, 750, "apple_golden"),
  S("diamond_sword", 1, 300, "diamond_sword"),
  S("diamond_chestplate", 1, 400, "diamond_chestplate"),
];
const SHOP_KEY = `${NS}:shop`;
export const getShop = () => getJSON(SHOP_KEY, DEFAULT_SHOP);
export const saveShop = (s) => setJSON(SHOP_KEY, s);
const label = (e) => `${e.amount > 1 ? e.amount + "x " : ""}${e.name ?? prettyName(e.id)}`;

export async function shopCommand(player) {
  const shop = getShop();
  if (!shop.length) return info(player, "§l§6Shop", "§7The shop is empty right now.");
  await menu(player, "§l§6Shop", `§7Money: §a${fmt(getMoney(player))}`,
    shop.map((e) => [`§f${label(e)}\n§a${fmt(e.price)}`, e.icon, () => buy(player, e)]));
}

async function buy(player, e) {
  const r = await show(player, new ModalFormData().title("§6Buy " + label(e))
    .slider(`§7Money: §a${fmt(getMoney(player))}\n§7Price: §a${fmt(e.price)}§7 each\n\nHow many?`, 1, 16, { valueStep: 1, defaultValue: 1 }));
  if (r.canceled) return;
  const times = r.formValues[0];
  const cost = e.price * times;
  if (getMoney(player) < cost) return player.sendMessage(TAG + `§cThat costs ${fmt(cost)}. You have ${fmt(getMoney(player))}.`);
  const inv = inventory(player);
  if (inv.emptySlotsCount === 0) return player.sendMessage(TAG + "§cYour inventory is full.");
  addMoney(player, -cost);
  for (let i = 0; i < times; i++) {
    const left = inv.addItem(makeItem(e));
    if (left) player.dimension.spawnItem(left, player.location);
  }
  player.sendMessage(TAG + `§aBought ${times > 1 ? times + "x " : ""}${label(e)} for ${fmt(cost)}.`);
  try { player.playSound("random.orb"); } catch {}
}

export async function shopEditor(player, back) {
  const shop = getShop();
  await menu(player, "§l§6Edit Shop", "§7Hold an item and add it, or click an item to change or remove it.", [
    ["§aAdd the item in my hand", "textures/items/emerald", () => addShopItem(player, back)],
    ...shop.map((e, i) => [`${label(e)}\n§a${fmt(e.price)}`, e.icon, () => editShopItem(player, i, back)]),
    ["§cReset to default shop", undefined, async () => {
      if (await confirm(player, "Reset Shop", "Bring back the default shop items?", "§cReset")) { saveShop(DEFAULT_SHOP); player.sendMessage(TAG + "§aShop reset."); }
    }],
  ], back);
}

async function addShopItem(player, back) {
  const held = inventory(player).getItem(player.selectedSlotIndex);
  if (!held) return player.sendMessage(TAG + "§cHold the item you want to sell in the shop.");
  const r = await show(player, new ModalFormData().title("§aAdd to Shop")
    .textField(`Item: §e${held.amount}x ${held.nameTag ?? prettyName(held.typeId)}§r\n(the amount and enchantments in your hand are used)\n\nPrice`, "50")
    .textField("Icon texture §7(optional)", "textures/items/diamond"));
  if (r.canceled) return;
  const price = toInt(r.formValues[0]);
  if (price === undefined || price < 0) return player.sendMessage(TAG + "§cEnter a price of 0 or more.");
  const shop = getShop();
  shop.push({ ...saveItem(held), price, icon: String(r.formValues[1]).trim() || undefined });
  saveShop(shop);
  player.sendMessage(TAG + "§aAdded to the shop.");
  await shopEditor(player, back);
}

async function editShopItem(player, i, back) {
  const shop = getShop();
  const e = shop[i];
  const r = await show(player, new ModalFormData().title("§eEdit " + label(e))
    .textField("Price", "50", { defaultValue: String(e.price) })
    .toggle("§cRemove from the shop", { defaultValue: false }));
  if (r.canceled) return;
  if (r.formValues[1]) shop.splice(i, 1);
  else {
    const price = toInt(r.formValues[0]);
    if (price === undefined || price < 0) return player.sendMessage(TAG + "§cEnter a price of 0 or more.");
    e.price = price;
  }
  saveShop(shop);
  player.sendMessage(TAG + "§aShop saved.");
  await shopEditor(player, back);
}

// ---------------------------------------------------------------- sell
export const DEFAULT_PRICES = {
  "minecraft:iron_ingot": 5, "minecraft:gold_ingot": 8, "minecraft:diamond": 40, "minecraft:emerald": 25,
  "minecraft:netherite_ingot": 300, "minecraft:arrow": 1, "minecraft:ender_pearl": 20,
  "minecraft:golden_apple": 15, "minecraft:totem_of_undying": 150,
  "minecraft:rotten_flesh": 1, "minecraft:bone": 1, "minecraft:string": 1,
};
const PRICE_KEY = `${NS}:prices`;
export const getPrices = () => getJSON(PRICE_KEY, DEFAULT_PRICES);
export const savePrices = (p) => setJSON(PRICE_KEY, p);

// Kit items can't be sold, so free kits can't be farmed for money.
function sellValue(item, prices) {
  if (!item || isKitItem(item)) return 0;
  return (prices[item.typeId] ?? 0) * item.amount;
}

export async function sellCommand(player) {
  const held = inventory(player).getItem(player.selectedSlotIndex);
  const prices = getPrices();
  const handValue = sellValue(held, prices);
  await menu(player, "§l§aSell", `§7Money: §a${fmt(getMoney(player))}\n§8Kit items can't be sold.`, [
    [`§fSell hand\n${handValue ? "§a" + fmt(handValue) : "§7can't sell this"}`, "textures/items/gold_ingot", () => sellHand(player)],
    ["§fSell everything", "textures/items/emerald", () => sellAll(player)],
    ["§fPrice list", "textures/items/book_writable", () => info(player, "§aSell Prices",
      Object.entries(prices).sort((a, b) => b[1] - a[1]).map(([id, p]) => `§f${prettyName(id)} §7- §a${fmt(p)}`).join("\n") || "§7Nothing can be sold.")],
  ]);
}

function sellHand(player) {
  const inv = inventory(player);
  const item = inv.getItem(player.selectedSlotIndex);
  const value = sellValue(item, getPrices());
  if (!value) return player.sendMessage(TAG + (isKitItem(item) ? "§cKit items can't be sold." : "§cYou can't sell that."));
  inv.setItem(player.selectedSlotIndex, undefined);
  addMoney(player, value);
  player.sendMessage(TAG + `§aSold ${item.amount}x ${prettyName(item.typeId)} for ${fmt(value)}.`);
  try { player.playSound("random.orb"); } catch {}
}

async function sellAll(player) {
  const inv = inventory(player);
  const prices = getPrices();
  let total = 0, count = 0;
  for (let i = 0; i < inv.size; i++) if (sellValue(inv.getItem(i), prices)) { total += sellValue(inv.getItem(i), prices); count++; }
  if (!total) return player.sendMessage(TAG + "§cNothing in your inventory can be sold.");
  if (!(await confirm(player, "§aSell Everything", `Sell ${count} stack(s) for §a${fmt(total)}§r?`, "§aSell"))) return;
  total = 0;
  for (let i = 0; i < inv.size; i++) {
    const v = sellValue(inv.getItem(i), prices);
    if (v) { total += v; inv.setItem(i, undefined); }
  }
  addMoney(player, total);
  player.sendMessage(TAG + `§aSold everything for ${fmt(total)}.`);
  try { player.playSound("random.orb"); } catch {}
}

export async function priceEditor(player, back) {
  const prices = getPrices();
  const held = inventory(player).getItem(player.selectedSlotIndex);
  await menu(player, "§l§aSell Prices", "§7Hold an item to set its price, or click one to change it.", [
    held ? [`§aSet price for ${prettyName(held.typeId)}`, "textures/items/gold_ingot", () => editPrice(player, held.typeId, back)] : null,
    ...Object.entries(prices).map(([id, p]) => [`${prettyName(id)}\n§a${fmt(p)}`, undefined, () => editPrice(player, id, back)]),
    ["§cReset to default prices", undefined, async () => {
      if (await confirm(player, "Reset Prices", "Bring back the default sell prices?", "§cReset")) { savePrices(DEFAULT_PRICES); player.sendMessage(TAG + "§aPrices reset."); }
    }],
  ], back);
}

async function editPrice(player, id, back) {
  const prices = getPrices();
  const r = await show(player, new ModalFormData().title("§a" + prettyName(id))
    .textField("Sell price for 1 item §7(0 = can't be sold)", "5", { defaultValue: String(prices[id] ?? 0) }));
  if (r.canceled) return;
  const p = toInt(r.formValues[0]);
  if (p === undefined || p < 0) return player.sendMessage(TAG + "§cEnter 0 or more.");
  if (p === 0) delete prices[id]; else prices[id] = p;
  savePrices(prices);
  player.sendMessage(TAG + "§aPrice saved.");
  await priceEditor(player, back);
}
