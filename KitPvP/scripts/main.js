// Stormy KitPvP - by ItzStormyDev (Rainfall Technologies) - femboystormy.me
// Commands: /kit /shop /sell /spawn, and /kitadmin for admins. Works with cheats off.
//   core.js   storage, settings, money, forms
//   items.js  saving and making items
//   kits.js   /kit + kit editor
//   shop.js   /shop /sell + editors
//   combat.js combat tag, kills, combat log, /spawn, safe zone
//   admin.js  admin menu
import { world, system, Player, CommandPermissionLevel, CustomCommandStatus } from "@minecraft/server";
import { NS, TAG, BOARDS, objective, settings, setMoney, scoreOf, playerFrom } from "./core.js";
import { kitCommand } from "./kits.js";
import { shopCommand, sellCommand } from "./shop.js";
import { onHit, onDeath, onLeave, punishCombatLog, sendToSpawn, spawnCommand, secondTick, fastTick } from "./combat.js";
import { adminMenu } from "./admin.js";

system.beforeEvents.startup.subscribe(({ customCommandRegistry: reg }) => {
  // Command callbacks can't change the world directly, so the work runs a tick later.
  const cmd = (name, description, fn) => reg.registerCommand(
    { name: `${NS}:${name}`, description, permissionLevel: CommandPermissionLevel.Any, cheatsRequired: false },
    (origin) => {
      const player = playerFrom(origin);
      if (!player) return { status: CustomCommandStatus.Failure, message: "Only players can use this command." };
      system.run(async () => {
        try { await fn(player); }
        catch (e) { player.sendMessage(TAG + "§cSomething went wrong. Tell an admin!"); console.warn(`[KitPvP] ${e?.stack ?? e}`); }
      });
      return { status: CustomCommandStatus.Success };
    });
  cmd("kit", "Pick a kit", kitCommand);
  cmd("shop", "Buy items", shopCommand);
  cmd("sell", "Sell items for money", sellCommand);
  cmd("spawn", "Go to spawn", spawnCommand);
  cmd("kitadmin", "KitPvP admin menu", adminMenu);
});

const safe = (name, fn) => () => { try { fn(); } catch (e) { console.warn(`[KitPvP] ${name}: ${e}`); } };

world.afterEvents.worldLoad.subscribe(() => {
  for (const id of Object.keys(BOARDS)) objective(id);
  system.runInterval(safe("second", secondTick), 20);
  system.runInterval(safe("protect", fastTick), 5);
  console.warn("[Stormy KitPvP] loaded - by ItzStormyDev (femboystormy.me)");
});

world.afterEvents.entityHurt.subscribe(({ hurtEntity, damageSource, damage }) => {
  try {
    const attacker = damageSource?.damagingEntity;
    if (damage > 0 && hurtEntity instanceof Player && attacker instanceof Player && attacker.id !== hurtEntity.id) onHit(hurtEntity, attacker);
  } catch {}
});

world.afterEvents.entityDie.subscribe(({ deadEntity, damageSource }) => {
  try { if (deadEntity instanceof Player) onDeath(deadEntity, damageSource); } catch (e) { console.warn(`[KitPvP] death: ${e}`); }
});

world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
  try {
    if (initialSpawn) {
      if (!player.getDynamicProperty(`${NS}:joined`)) {
        player.setDynamicProperty(`${NS}:joined`, true);
        setMoney(player, settings().startMoney);
        system.runTimeout(() => { if (player.isValid) player.sendMessage(TAG + "§eWelcome! Use §6/kit§e to pick a kit, §6/shop§e to buy items and §6/spawn§e to go back."); }, 40);
      } else if (scoreOf("money", player) === 0) setMoney(player, 0); // make sure they show on the board
      punishCombatLog(player);
    } else {
      // After dying: back to spawn, then pick a kit.
      if (sendToSpawn(player)) player.sendMessage(TAG + "§7You died. Use §6/kit§7 to get a new kit.");
    }
  } catch (e) { console.warn(`[KitPvP] spawn: ${e}`); }
});

world.afterEvents.playerLeave.subscribe(({ playerId }) => onLeave(playerId));
