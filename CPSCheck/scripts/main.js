// Stormy CPS Check - by ItzStormyDev (Rainfall Technologies) - femboystormy.me
// Commands: /cps (show your own CPS) and /cpsadmin (staff menu). Works with cheats off.
//   tracker.js  click counting, CPS, flags, settings
//   menu.js     /cps and the /cpsadmin forms
import { world, system, Player, CommandPermissionLevel, CustomCommandStatus } from "@minecraft/server";
import { NS, TAG, settings, addClick, secondTick, displayTick, forget } from "./tracker.js";
import { cpsCommand, adminMenu } from "./menu.js";

function playerFrom(origin) {
  const e = origin.sourceEntity ?? origin.initiator;
  return e instanceof Player ? e : undefined;
}

system.beforeEvents.startup.subscribe(({ customCommandRegistry: reg }) => {
  // Command callbacks can't change the world directly, so the work runs a tick later.
  const cmd = (name, description, fn) => reg.registerCommand(
    { name: `${NS}:${name}`, description, permissionLevel: CommandPermissionLevel.Any, cheatsRequired: false },
    (origin) => {
      const player = playerFrom(origin);
      if (!player) return { status: CustomCommandStatus.Failure, message: "Only players can use this command." };
      system.run(async () => {
        try { await fn(player); }
        catch (e) { player.sendMessage(TAG + "§cSomething went wrong. Tell an admin!"); console.warn(`[CPS Check] ${e?.stack ?? e}`); }
      });
      return { status: CustomCommandStatus.Success };
    });
  cmd("cps", "Show or hide your clicks per second", cpsCommand);
  cmd("cpsadmin", "CPS Check staff menu", adminMenu);
});

const safe = (name, fn) => () => { try { fn(); } catch (e) { console.warn(`[CPS Check] ${name}: ${e}`); } };

world.afterEvents.worldLoad.subscribe(() => {
  system.runInterval(safe("second", secondTick), 20);
  system.runInterval(safe("display", displayTick), 4);
  console.warn("[Stormy CPS Check] loaded - by ItzStormyDev (femboystormy.me)");
});

// Clicks the game lets scripts see: hitting a player or mob, and hitting a block.
world.afterEvents.entityHitEntity.subscribe(({ damagingEntity }) => {
  try { addClick(damagingEntity); } catch {}
});
world.afterEvents.entityHitBlock.subscribe(({ damagingEntity }) => {
  try { if (settings().countBlocks) addClick(damagingEntity); } catch {}
});

world.afterEvents.playerLeave.subscribe(({ playerId }) => forget(playerId));
