# Attack Controller Web changelog

## 0.1.0

- Added a static ATTACK button at the bottom center of the character window, 40 px from the bottom, supporting wide, medium and narrow dual-panel or shared-panel layouts.
- Added manual native Start Fight, temporary weapon, melee and Leave selection, plus an optional Space hotkey disabled by default.
- Added bounded resize reconciliation; a layout replacement more than one second after the last resize may require another resize or a reload.
- Completed live desktop combat validation, including suppression of overlapping manual inputs. Narrow-layout active combat and other combat scenarios remain unverified.
- Recorded scoped resolver and combined war configuration measurements in INFO; final-position clearance, unequipped temporary markup and the optional hotkey require further live verification.
