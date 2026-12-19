// Stormy Staff TP - by ItzStormyDev (Rainfall Technologies) - femboystormy.me
// Commands (staff only, works with cheats off):
//   /stafftp            menu of online players: pick one to teleport to them
//   /stafftp <player>   teleport straight to that player
//   /tpback             go back to where you were before your last staff teleport
//   teleport.js  staff check, teleporting, the "back" spot
//   menu.js      the /stafftp form
import { world, system, Player, CommandPermissionLevel, CustomCommandStatus, CustomCommandParamType } from "@minecraft/server";
import { NS, TAG, isStaff, teleportTo, goBack } from "./teleport.js";
import { staffMenu } from "./menu.js";

function playerFrom(origin) {
  const e = origin.sourceEntity ?? origin.initiator;
  return e instanceof Player ? e : undefined;
}

system.beforeEvents.startup.subscribe(({ customCommandRegistry: reg }) => {
  // Command callbacks can't change the world directly, so the work runs a tick later.
  const cmd = (def, fn) => reg.registerCommand(
    { permissionLevel: CommandPermissionLevel.Any, cheatsRequired: false, ...def, name: `${NS}:${def.name}` },
    (origin, ...args) => {
      const player = playerFrom(origin);
      if (!player) return { status: CustomCommandStatus.Failure, message: "Only players can use this command." };
      if (!isStaff(player)) return { status: CustomCommandStatus.Failure, message: "Only staff can use this." };
      system.run(async () => {
        try { await fn(player, ...args); }
        catch (e) { player.sendMessage(TAG + "§cSomething went wrong. Tell an admin!"); console.warn(`[Staff TP] ${e?.stack ?? e}`); }
      });
      return { status: CustomCommandStatus.Success };
    });

  cmd({
    name: "stafftp",
    description: "Staff: teleport to a player (no name opens a menu)",
    optionalParameters: [{ type: CustomCommandParamType.PlayerSelector, name: "player" }],
  }, (player, targets) => {
    const list = (targets ?? []).filter((p) => p?.isValid && p.id !== player.id);
    if (!targets) return staffMenu(player);
    if (!list.length) return player.sendMessage(TAG + "§cNo other player found with that name.");
    teleportTo(player, list[0]);
  });

  cmd({ name: "tpback", description: "Staff: go back to where you were before /stafftp" }, goBack);
});

world.afterEvents.worldLoad.subscribe(() => {
  console.warn("[Stormy Staff TP] loaded - by ItzStormyDev (femboystormy.me)");
});
