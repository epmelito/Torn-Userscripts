
 // ==UserScript==
 // @name         Likidy's Always-Active War Attack Links
 // @namespace    local.torn.warattack
 // @version      0.1.2
 // @description  Keep war Attack labels clickable, including middle-click.
 // @match        https://www.torn.com/factions.php*
 // @match        https://torn.com/factions.php*
 // @grant        none
 // @run-at       document-end
 // ==/UserScript==

 (() => {
   'use strict';

   if (window.top !== window.self ||
       window.__likidyWarAttackV012) return;

   window.__likidyWarAttackV012 = true;

   const style = document.createElement('style');

   style.textContent = `
     ul.members-list li.enemy .attack,
     ul.members-list li.enemy .attack span.t-gray-9 {
       pointer-events: auto !important;
       cursor: pointer !important;
     }

     ul.members-list li.enemy .attack span.t-gray-9 {
       color: #67bdff !important;
     }
   `;

   (document.head || document.documentElement)
     .appendChild(style);

   function getAttackUrl(element) {
     if (!location.hash.startsWith('#/war/')) {
       return null;
     }

     const target = element instanceof Element
       ? element
       : element?.parentElement;

     if (!target || target.closest('a[href]')) {
       return null;
     }

     const row = target.closest(
       'ul.members-list li.enemy'
     );

     if (!row) return null;

     const attackCell = target.closest('.attack');

     const disabled =
       target.closest('span.t-gray-9') ||
       attackCell?.querySelector('span.t-gray-9');

     if (!disabled ||
         disabled.textContent.trim() !== 'Attack') {
       return null;
     }

     const profile = row.querySelector(
       'a[href*="profiles.php"][href*="XID="]'
     );

     if (!profile) return null;

     let playerId;

     try {
       playerId = new URL(
         profile.href,
         location.origin
       ).searchParams.get('XID');
     } catch (_) {
       return null;
     }

     if (!/^\d+$/.test(playerId || '')) {
       return null;
     }

     return `${location.origin}/page.php?sid=attack&user2ID=${playerId}`;
   }

   document.addEventListener('click', event => {
     if (event.button !== 0) return;

     const url = getAttackUrl(event.target);
     if (!url) return;

     event.preventDefault();
     event.stopImmediatePropagation();

     if (event.ctrlKey || event.metaKey || event.shiftKey) {
       window.open(url, '_blank', 'noopener');
     } else {
       location.assign(url);
     }
   }, true);

   document.addEventListener('auxclick', event => {
     if (event.button !== 1) return;

     const url = getAttackUrl(event.target);
     if (!url) return;

     event.preventDefault();
     event.stopImmediatePropagation();

     window.open(url, '_blank', 'noopener');
   }, true);

   document.addEventListener('mousedown', event => {
     if (event.button !== 1) return;

     if (getAttackUrl(event.target)) {
       event.preventDefault();
     }
   }, true);
 })();
