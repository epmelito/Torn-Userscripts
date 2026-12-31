# Attack Hospital Timer for Web

Shows an attack target's hospital countdown in the character window. An optional personal countdown appears on My Faction while you are hospitalized. The timer is advisory and does not perform attacks or medical actions.

## Installation and setup

Install this Web edition in Tampermonkey and open Torn. In the Tampermonkey userscript menu, select **Hospital timer: Set / change API key** and enter a Torn Public API key. The only required selection is **User > Basic**; a custom key must include that selection. Use the menu's **Clear API key** command to remove the saved key.

The personal countdown is off by default and does not require an API key. On your own profile, open **Attack Hospital Timer Settings** and enable **Personal hospital timer**. The setting is saved and takes effect immediately.

## Countdown colors

- **Attack target:** white above 60 seconds; yellow at 60 seconds or less; orange at 10 seconds or less; red at 3 seconds or less.
- **Personal:** orange above 20 minutes; green at 20 minutes or less.

## Requests and privacy

Tampermonkey stores the API key and personal-timer setting locally. The attack timer requests the target's public status from `api.torn.com`, sending the target ID and your API key. It refreshes at most once every 30 seconds while continuously tracking the same target; network and invalid-response retries are scheduled at least 45 seconds after the previous request started. The attack timer is designed to suspend API requests while the page is hidden and during combat through the confirmed result. API errors stop automatic retries for the current target. The optional personal timer reads Torn sidebar data locally and makes no additional API request.

## Limitations

The timers depend on Torn's page structure and status data and may stop appearing if these change. The personal timer is shown only when a valid sidebar expiry is available. Countdown accuracy depends on your device clock. Combat suspension and post-combat behavior, as well as combined war-script performance, still require live verification.

Unusually delayed page changes may prevent the target timer from reappearing; navigating or resizing can trigger another placement check.
