# Always-Active War Attack Links

Provides navigation to an enemy's attack page from the war member list using click or middle-click, including on gray Attack labels. The script does not initiate combat or bypass attack-page eligibility; Torn determines eligibility on the attack page.

## Outstanding review concerns

- The style and document-level listeners remain active on other factions routes; only the event lookup checks the war route.
- The listeners do not reject synthetic events.
- The gray-label selector can match an Attack span outside an attack cell within an enemy row. Native disabled-control reasons are not checked before navigation.

Live Tampermonkey and Torn behavior, including attack-page eligibility and disabled-control states, remains unverified.
