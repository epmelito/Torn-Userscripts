'use strict';

const KEY_URL = 'https://www.torn.com/preferences.php#tab=api?step=addNewKey&user=perks&title=gym-advisor';
const integer = value => Number.isSafeInteger(value) && value >= 0;
const accountId = value => integer(value) && value > 0;

function readSelfAccount(document) {
  const ids = selector => [...document.querySelectorAll(selector)].map(link => {
    try { const url = new URL(link.href, 'https://www.torn.com');
      if (url.protocol !== 'https:' || !['www.torn.com', 'torn.com'].includes(url.hostname) || url.pathname !== '/profiles.php') return null;
      const id = url.searchParams.get('XID');
      return /^[1-9]\d*$/.test(id || '') && accountId(Number(id)) ? Number(id) : null;
    } catch (_) { return null; }
  }).filter(Boolean);
  const header = new Set(ids('#header-root a[href*="profiles.php"]'));
  const sidebar = new Set(ids('#sidebarroot [class*="menuValue__"] a[href*="profiles.php"], #sidebarroot a[class*="menuValue__"][href*="profiles.php"]'));
  const matches = [...sidebar].filter(id => header.has(id));
  return matches.length === 1 ? matches[0] : null;
}
function nativeGymIds(button) {
  const ids = new Set();
  for (const icon of button.querySelectorAll('[class*="gym-"]')) for (const token of (icon.className?.toString() || '').split(/\s+/)) {
    const match = token.match(/^gym-(\d+)(?:___[\w-]+)?$/);
    if (match) ids.add(Number(match[1]));
  }
  return ids;
}
function resolveNativeGym(root, catalogue, text, fallback = null) {
  const name = text.match(/\bWelcome to\s+([^!\n]{2,60})!/i)?.[1]?.trim().toLowerCase();
  const named = catalogue.get(name) || fallback;
  const buttons = [...(root?.querySelectorAll?.('button[class*="gymButton___"]') ?? [])];
  const active = buttons.filter(button => [...button.classList].some(token => /^active___[\w-]+$/.test(token)));
  if (!active.length) return buttons.length ? null : named || null;
  if (active.length !== 1) return null;
  const modifiers = [...active[0].classList].filter(token => /^[a-zA-Z][\w-]*___[\w-]+$/.test(token) &&
    !/^(?:gymButton___|tt-|tga-)/i.test(token));
  const ids = nativeGymIds(active[0]);
  if (modifiers.length !== 1 || ids.size !== 1) return null;
  const id = [...ids][0], gym = [...catalogue.values()].find(item => item.id === id);
  return gym && (!named || named.id === id) ? gym : null;
}

module.exports = { readSelfAccount, nativeGymIds, resolveNativeGym, KEY_URL };
