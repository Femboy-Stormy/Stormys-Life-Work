// Stormy Staff TP - staff check, teleporting and the "back" spot.
// Made by ItzStormyDev (Rainfall Technologies) - https://femboystormy.me
import { world } from "@minecraft/server";

export const NS = "stafftp";
export const VERSION = "0.1.0";
export const TAG = "§8[§bStaff TP§8]§r ";
const BACK_KEY = `${NS}:back`;

// ---------------------------------------------------------------- permissions
export function isOp(player) {
  try { if (player.playerPermissionLevel >= 2) return true; } catch {}
  try { if (player.commandPermissionLevel >= 1) return true; } catch {}
  return false;
}
export function isStaff(player) {
  return isOp(player) || player.hasTag("admin") || player.hasTag("staff");
}

// ---------------------------------------------------------------- helpers
const DIM_NAMES = { "minecraft:overworld": "Overworld", "minecraft:nether": "Nether", "minecraft:the_end": "The End" };
export const dimName = (dim) => DIM_NAMES[dim.id] ?? dim.id.replace("minecraft:", "");
export const coords = (loc) => `${Math.floor(loc.x)}, ${Math.floor(loc.y)}, ${Math.floor(loc.z)}`;

function tellStaff(text, except) {
  for (const p of world.getAllPlayers()) if (p.id !== except.id && isStaff(p)) p.sendMessage(TAG + text);
}

export function getBack(player) {
  try {
    const raw = player.getDynamicProperty(BACK_KEY);
    return typeof raw === "string" ? JSON.parse(raw) : undefined;
  } catch { return undefined; }
}

// ---------------------------------------------------------------- teleporting
export function teleportTo(staff, target) {
  if (!target?.isValid) return staff.sendMessage(TAG + "§cThat player left.");
  if (target.id === staff.id) return staff.sendMessage(TAG + "§cYou can't teleport to yourself.");
  // Remember where staff were, so /tpback can return them (kept across rejoins).
  const here = staff.location;
  staff.setDynamicProperty(BACK_KEY, JSON.stringify({ x: here.x, y: here.y, z: here.z, dim: staff.dimension.id }));
  staff.teleport(target.location, { dimension: target.dimension, rotation: target.getRotation() });
  staff.sendMessage(TAG + `§7Teleported to §e${target.name} §8(${dimName(target.dimension)} ${coords(target.location)})§7. Use §b/tpback§7 to go back.`);
  // Other staff see it, so staff teleports stay visible to the team. The player isn't told.
  tellStaff(`§e${staff.name} §7teleported to §e${target.name}§7.`, staff);
}

export function goBack(staff) {
  const back = getBack(staff);
  if (!back) return staff.sendMessage(TAG + "§7There is nowhere to go back to yet.");
  let dimension;
  try { dimension = world.getDimension(back.dim); } catch { dimension = staff.dimension; }
  staff.teleport({ x: back.x, y: back.y, z: back.z }, { dimension });
  staff.setDynamicProperty(BACK_KEY, undefined);
  staff.sendMessage(TAG + `§7Back to where you were §8(${dimName(dimension)} ${coords(back)})§7.`);
}
