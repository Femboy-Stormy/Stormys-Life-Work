// Stormy Staff TP - the /stafftp menu.
// Made by ItzStormyDev (Rainfall Technologies) - https://femboystormy.me
import { world, system } from "@minecraft/server";
import { ActionFormData, FormCancelationReason } from "@minecraft/server-ui";
import { TAG, VERSION, isStaff, dimName, coords, getBack, teleportTo, goBack } from "./teleport.js";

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

export async function staffMenu(player) {
  const list = world.getAllPlayers()
    .filter((p) => p.id !== player.id)
    .sort((a, b) => a.name.localeCompare(b.name));
  const back = getBack(player);
  const form = new ActionFormData()
    .title("§bStaff TP")
    .body(list.length
      ? `§7Pick a player to teleport to them. They won't be told, but other staff will see it.\n§8v${VERSION} by ItzStormyDev`
      : "§7Nobody else is online.");
  for (const p of list) form.button(`${isStaff(p) ? "§6" : "§f"}${p.name}\n§8${dimName(p.dimension)} ${coords(p.location)}`);
  if (back) form.button("§eGo back\n§8Where you were before");
  form.button("§8Close");
  const res = await show(player, form);
  if (res.canceled) return;
  if (res.selection < list.length) return teleportTo(player, list[res.selection]);
  if (back && res.selection === list.length) return goBack(player);
}
