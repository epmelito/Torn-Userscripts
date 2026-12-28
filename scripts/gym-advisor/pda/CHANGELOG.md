# Gym Advisor PDA changelog

## 0.9.1

- Withdraw experimental Nice merit mode; ordinary training recommendations, protections and diagnostics remain available.

## 0.9.0

- Add optional Nice merit beta with manual training recommendations and protection.
- Add optional diagnostic recording and export for feedback.
- Improve training outcome tracking and recovery when results are uncertain.

## 0.8.2

- Keep API key entry available and use a saved dedicated key before Torn PDA's built-in key when available.
- Validate replacement keys and perk data before saving; retain the existing key and perks if validation or storage fails, and report storage errors.
- Clear only the dedicated key and fall back to Torn PDA's built-in key when available.
- Prevent outdated perk responses from overwriting newer changes, share duplicate requests and allow retry after a timeout.
- Show key and perk action feedback in Settings, and keep Settings open after saving preferences.

## 0.8.1

- Fix overlapping gain previews on locked stat tiles.
- Hide gain previews while a stat is restricted by Gym Advisor or locked by TornTools.

## 0.8.0

- Includes the standard gym membership notifications and membership discovery corrections documented in 0.7.0.
- Add War stacking mode to block training and suspend recommendations, automatic count updates and gain previews until the mode is turned off.
- Refine stat gain and multi-train estimates, and display gain previews to two decimal places.
- Correct gym catalogue multipliers for Pioneer Fitness, Anabolic Anomalies and Jail Gym.
- Gain scaling above 50 million remains provisional and has not been independently confirmed against the revised spreadsheet.

## 0.7.0

- Notify when standard gym memberships become available for purchase, including their price when available.
- Correct gym membership discovery and ownership handling, exclude unavailable gyms from recommendations, and correct the Balboas Gym and Frontline Fitness catalogue IDs.
- Release verification: a genuine live unlock and the native `seen___` state remain unverified; the user explicitly accepted these outstanding checks.

## 0.6.2

- Fixed happiness detection in narrow responsive layouts where Torn displays only the current happiness value.

## 0.6.1

- Aligned the userscript description across Web and PDA metadata; functionality is unchanged.

## 0.6.0

- Read current happiness from Torn's resource UI, including outside the gym, and automatically recalculate recommendations and gain estimates when it changes.
- Use an explicit 5,025 happiness estimate only when live happiness is unavailable, with a warning that clears when live readings return.
- Reset completed training batches after gradual energy regeneration reaches the existing new-batch threshold.
- Prevent reuse of stale cached allocations during incomplete stat or energy readings; recalculate on recovery while preserving manual edits.
- Correct the compact information layout: title and Settings share the first row, followed by separate left-aligned gym/energy, target ratio, and perk rows at every viewport width.

## 0.5.0

- Baseline at changelog creation, matching the current script version. Earlier changes are not documented here.
