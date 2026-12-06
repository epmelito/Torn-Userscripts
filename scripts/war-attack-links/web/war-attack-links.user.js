
 // ==UserScript==
 // @name         Likidy's Always-Active War Attack Links
 // @namespace    local.torn.warattack
 // @version      0.1.3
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

   function updateStyle() {
     style.disabled = !location.hash.startsWith('#/war/');
   }

   updateStyle();
   window.addEventListener('hashchange', updateStyle);
   window.addEventListener('popstate', updateStyle);
   for (const method of ['pushState', 'replaceState']) {
     const original = history[method];
     history[method] = function (...args) {
       const result = original.apply(this, args);
       updateStyle();
       return result;
     };
   }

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

     if (!attackCell || !row.contains(attackCell)) return null;

     const disabled = attackCell.querySelector('span.t-gray-9');

     if (!disabled ||
         disabled.textContent.trim() !== 'Attack') {
       return null;
     }

     const profiles = row.querySelectorAll('a[href*="profiles.php"]');
     let playerId = null;

     for (const profile of profiles) {
       let url;
       try {
         url = new URL(profile.href, location.origin);
       } catch (_) {
         return null;
       }

       const ids = url.searchParams.getAll('XID');
       if (url.protocol !== 'https:' ||
           !['torn.com', 'www.torn.com'].includes(url.hostname) ||
           url.port || url.username || url.password ||
           url.pathname !== '/profiles.php' || ids.length !== 1 ||
           !/^[1-9]\d*$/.test(ids[0]) ||
           !Number.isSafeInteger(Number(ids[0])) ||
           (playerId !== null && playerId !== ids[0])) {
         return null;
       }
       playerId = ids[0];
     }

     if (playerId === null) return null;

     return `${location.origin}/page.php?sid=attack&user2ID=${playerId}`;
   }

   document.addEventListener('click', event => {
     if (!event.isTrusted || event.button !== 0) return;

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
     if (!event.isTrusted || event.button !== 1) return;

     const url = getAttackUrl(event.target);
     if (!url) return;

     event.preventDefault();
     event.stopImmediatePropagation();

     window.open(url, '_blank', 'noopener');
   }, true);

   document.addEventListener('mousedown', event => {
     if (!event.isTrusted || event.button !== 1) return;

     if (getAttackUrl(event.target)) {
       event.preventDefault();
     }
   }, true);
 })();
