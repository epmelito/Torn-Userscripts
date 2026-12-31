# Attack Hospital Timer for Torn PDA

Shows an attack target's hospital countdown and an optional personal hospital countdown on My Faction. The attack timer uses Torn PDA's configured API key. Configure that key in PDA before using the attack timer; no separate key is entered in the script.

The personal timer is off by default. On your own profile, open **Attack Hospital Timer Settings** and enable **Personal hospital timer**. The setting is stored locally. The timer reads Torn's sidebar data locally without an additional API request and appears only while a valid hospital expiry is available.

Install the PDA script through Torn PDA's userscript manager. The script makes Torn API requests for the target's public status while the attack page is visible and combat is inactive. If the native key, page structure or sidebar data is unavailable, the corresponding feature may not appear.

Live PDA verification of the full edition, mobile positioning and combat transitions remains outstanding. The settings section appears only when the script can identify your own profile from a unique valid native header profile identity.
