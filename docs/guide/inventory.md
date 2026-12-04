---
description: Read the CS2 inventory and storage units with node-cs2, and open crates, apply or remove stickers, patches and keychains, use name tags, craft, delete and handle volatile (rental) items.
---

# Inventory & item operations

After `connectedToGC`, node-cs2 keeps your CS2 inventory in `cs2.inventory` and updates it as the Game Coordinator reports changes. This page covers reading the inventory and storage units, and every method that changes items.

All item IDs are 64-bit values. Use decimal strings such as `'31231842957'`, as found in `item.id`.

## Reading the inventory

```js
cs2.on('connectedToGC', () => {
	console.log(`${cs2.inventory.length} items`);
	for (const item of cs2.inventory) {
		console.log(item.id, item.def_index, item.paint_index, item.paint_wear, item.custom_name);
	}
});

cs2.on('itemAcquired', (item) => console.log('New item', item.id));
cs2.on('itemChanged', (oldItem, newItem) => console.log('Changed', newItem.id));
cs2.on('itemRemoved', (item) => console.log('Removed', item.id));
```

Inventory items are decoded `CSOEconItem` objects with extra fields parsed from their attributes:

| Field                                                          | Type                                                                | Notes                                                 |
| -------------------------------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------- |
| `id`                                                           | `string`                                                            | 64-bit item ID                                        |
| `def_index`, `quality`, `level`, `flags`, `origin`, `quantity` | `number`                                                            |                                                       |
| `position`                                                     | `number`                                                            | Inventory position; `0` for new, unacknowledged items |
| `custom_name`, `custom_desc`                                   | `string`                                                            | Name tag / description, if any                        |
| `paint_index`, `paint_seed`, `paint_wear`                      | `number`                                                            | Only on painted items                                 |
| `tradable_after`                                               | `Date`                                                              | Only when the item has a trade cooldown               |
| `kill_eater_value`, `kill_eater_score_type`                    | `number`                                                            | StatTrak count and type                               |
| `quest_id`                                                     | `number`                                                            |                                                       |
| `stickers`                                                     | `{ slot, sticker_id, wear, scale, rotation, offset_x, offset_y }[]` | Only when the item has stickers                       |
| `casket_id`                                                    | `string`                                                            | Storage unit that holds this item, if any             |
| `casket_contained_item_count`                                  | `number`                                                            | Only on storage units (`def_index` 1201)              |
| `attribute`                                                    | `{ def_index, value_bytes }[]`                                      | Raw attributes                                        |

Items stored in a storage unit also appear in `cs2.inventory`, with `casket_id` set, once the GC has loaded them (for example after `getCasketContents()`). Filter on `casket_id` when you only want the items outside storage units:

```js
const outside = cs2.inventory.filter((item) => !item.casket_id);
```

## Storage units

```js
const unit = cs2.inventory.find((item) => item.def_index === 1201);

const contents = await cs2.getCasketContents(unit.id); // EconItem[]
console.log(`${contents.length} of ${unit.casket_contained_item_count} items`);

cs2.addToCasket(unit.id, someItemId); // move an item in
cs2.removeFromCasket(unit.id, someItemId); // move an item out
```

`getCasketContents()` answers from `cs2.inventory` when all contents are already loaded, resolves `[]` for an empty unit, and otherwise asks the GC (timeout `_casketTimeout`, 30 s). It rejects with a plain `Error` if no storage unit with that ID is in the inventory.

`addToCasket()` and `removeFromCasket()` are fire-and-forget. Watch `itemChanged` or `itemCustomizationNotification` (`CasketAdded`, `CasketRemoved`) to confirm.

## Methods that wait for the GC

These methods send a request and resolve when the GC sends a matching `itemCustomizationNotification`. They resolve with the item IDs in that notification (`string[]`), or call an error-first callback `(err, itemIds)`.

| Method                                                                              | Does                                                                       | Timeout property (default)    |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ----------------------------- |
| `openCrate(toolItemId, subjectItemId[, forRental, pointsRemaining, volatileLimit])` | Opens a crate (`subjectItemId`) with a key (`toolItemId`)                  | `_crateTimeout` (30 s)        |
| `extractSticker(itemId, stickerSlot)`                                               | Extracts the sticker in a slot                                             | `_stickerTimeout` (10 s)      |
| `encapsulateSticker(stickerId)`                                                     | Encapsulates a sticker item                                                | `_stickerTimeout` (10 s)      |
| `applyPatch(itemId, patchId[, patchSlot])`                                          | Applies a patch to an agent                                                | `_stickerTimeout` (10 s)      |
| `removePatch(itemId, patchSlot)`                                                    | Removes the patch in a slot                                                | `_stickerTimeout` (10 s)      |
| `applyKeychain(itemId, keychainId[, keychainSlot])`                                 | Attaches a keychain (charm)                                                | `_stickerTimeout` (10 s)      |
| `loadVolatileItemContents(volatileItemId)`                                          | Loads the contents of a volatile (rental) item; resolves with `EconItem[]` | `_volatileItemTimeout` (30 s) |
| `claimVolatileItemReward(defindex)`                                                 | Claims a volatile item reward                                              | `_volatileItemTimeout` (30 s) |

```js
try {
	const itemIds = await cs2.openCrate(keyId, crateId);
	console.log('GC reported items', itemIds);
} catch (err) {
	if (err.uncertain) {
		// The crate may or may not have been opened. Check cs2.inventory; never retry blindly.
	}
	console.error(`openCrate failed [${err.code}]: ${err.message}`);
}

await cs2.extractSticker(weaponId, 0);
await cs2.applyPatch(agentId, patchId, 1);
await cs2.applyKeychain(weaponId, charmId); // slot is optional
```

Callback form:

```js
cs2.removePatch(agentId, 1, (err, itemIds) => {
	if (err) return console.error(err.code, err.message);
	console.log('Patch removed', itemIds);
});
```

::: warning Mutations are never retried
If a mutation was sent and then fails (`TIMEOUT`, `DISCONNECTED`, `CANCELLED`), its error has `uncertain: true`: the GC may have performed it. Check `cs2.inventory` before deciding what to do. node-cs2 also quarantines that item for the lifetime of the instance, so later requests for it reject with `UNCERTAIN_PREVIOUS_RESULT`. See [request lifecycle](./events-and-errors.md#request-lifecycle).
:::

Requests for the same item are queued and sent one at a time. `redeemFreeReward()` and `claimVolatileItemReward()` share one global queue, because their notifications carry no request ID.

## Fire-and-forget methods

These send a message and return immediately. No response is awaited, so they never fail with a `RequestError`; confirm the result through inventory events.

| Method                                                                 | Does                                                                                    |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `nameItem(nameTagId, itemId, name)`                                    | Renames an item with a name tag                                                         |
| `deleteItem(itemId)`                                                   | **Permanently** deletes an item                                                         |
| `craft(itemIds, recipe)`                                               | Crafts items with a recipe; the GC answers with `craftingComplete(recipe, itemIds)`     |
| `addToCasket(casketId, itemId)` / `removeFromCasket(casketId, itemId)` | Moves an item into or out of a storage unit                                             |
| `removeKeychain(itemId)`                                               | Removes the keychain from an item                                                       |
| `acknowledgeRentalExpiration(crateItemId)`                             | Acknowledges that a rental expired                                                      |
| `ackPetEvent(petItemId)`                                               | Acknowledges a pet event; throws unless `petItemId` is a non-zero uint64 decimal string |

```js
cs2.nameItem(nameTagId, weaponId, 'My AK');
cs2.once('itemChanged', (oldItem, newItem) => console.log(newItem.custom_name));
```

## Customization notifications

Every customization result from the GC is also emitted as `itemCustomizationNotification(itemIds, type)`. `type` is a value of `NodeCS2.ItemCustomizationNotification`:

```js
const { ItemCustomizationNotification } = require('node-cs2');

cs2.on('itemCustomizationNotification', (itemIds, type) => {
	const name = Object.keys(ItemCustomizationNotification).find((k) => ItemCustomizationNotification[k] === type);
	console.log(name || type, itemIds);
});
```

Common values: `NameItem` (1006), `UnlockCrate` (1007), `CasketAdded` (1013), `CasketRemoved` (1014), `CasketContents` (1012), `ExtractSticker` (1054), `EncapsulateSticker` (1055), `ApplySticker` (1086), `RemovePatch` (1089), `ApplyPatch` (1090), `ApplyKeychain` (1091), `RemoveKeychain` (1092). The full list is in the [API reference](../api.md#enums).

A notification alone isn't proof that a mutation happened. The protocol can't tell a late duplicate from a new answer, so verify the inventory for anything that matters.

## What has been verified

Payloads and response decoding are tested offline against independent wire fixtures. No item operation has been verified against a live account yet. The [feature support matrix](./protocol.md#feature-support) lists the evidence and prerequisites per method.
