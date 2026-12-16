'use strict';

const STATS = new Set(['strength', 'speed', 'defense', 'dexterity']);
const hasPrefix = (node, prefix) => node?.nodeType === 1 &&
  [...node.classList].some(token => token.startsWith(prefix));
// Compare decimal values exactly, without changing the reported precision.
const comparableGain = gain => {
  const [whole, fraction = ''] = gain.split('.');
  return whole + '.' + fraction.replace(/0+$/, '');
};
const sameResult = (left, right) => left?.status === 'present' && right?.status === 'present' &&
  left.stat === right.stat && comparableGain(left.reportedGain) === comparableGain(right.reportedGain);

// Match the observed hierarchy, not just a generic alert or a generated suffix.
function nativeResult(root) {
  if (!root?.querySelectorAll || root.isConnected === false) return { status: 'unavailable' };
  const found = [...root.querySelectorAll('p[role="alert"]')].filter(node => {
    const container = node.parentElement, wrapper = container?.parentElement;
    const message = wrapper?.parentElement, content = message?.parentElement;
    return hasPrefix(node, 'gained___') && container?.tagName === 'DIV' &&
      wrapper?.tagName === 'DIV' && hasPrefix(wrapper, 'messageWrapper___') &&
      message?.tagName === 'DIV' && hasPrefix(message, 'message___') &&
      hasPrefix(message, 'success___') && hasPrefix(message, 'default___') &&
      content?.tagName === 'DIV' && hasPrefix(content, 'gymContent___') && root.contains(content);
  });
  if (found.length > 1) return { status: 'ambiguous' };
  if (!found.length) return { status: 'absent' };
  const element = found[0];
  const text = (element.textContent || '').trim();
  const match = /^You gained ((?:0|[1-9]\d{0,19}|[1-9]\d{0,2}(?:,\d{3}){1,6})(?:\.\d{1,20})?) (strength|speed|defense|dexterity)$/i.exec(text);
  if (!match) return { status: 'invalid', element, text: text.slice(0, 120) };
  const gain = match[1].replace(/,/g, '');
  if (gain.split('.')[0].length > 20) return { status: 'invalid', element, text: text.slice(0, 120) };
  return { status: 'present', element, text, stat: match[2].toLowerCase(), reportedGain: gain };
}

// The caller drains its observer before capture, then passes only subsequent
// mutation records. This component does not install an observer or infer action attribution.
function captureNativeResult(root, expectedStat) {
  const baseline = nativeResult(root);
  const seen = new WeakSet();
  let delivered = null, contradiction = null, ambiguous = false;
  return {
    evaluate(records) {
      if (!STATS.has(expectedStat) || !Array.isArray(records)) return { status: 'invalid' };
      if (contradiction) return { ...contradiction };
      const current = nativeResult(root);
      if (ambiguous || baseline.status === 'ambiguous' || baseline.status === 'unavailable' || current.status === 'ambiguous' || current.status === 'unavailable') {
        ambiguous = true;
        return { status: 'ambiguous' };
      }
      let changed = false;
      for (const record of records) {
        if (!record || typeof record !== 'object' || seen.has(record)) continue;
        seen.add(record);
        if (!current.element) continue;
        if (record.type === 'characterData' && current.element.contains(record.target)) changed = true;
        if (record.type === 'childList' && (current.element.contains(record.target) ||
            [...(record.addedNodes || [])].some(node => node === current.element || node.contains?.(current.element)))) changed = true;
      }
      if (!changed) return { status: 'stale' };
      if (current.status !== 'present') return { status: 'invalid' };
      if (delivered) {
        if (sameResult(delivered, current)) return { status: 'stale' };
        contradiction = { status: 'contradictory', stat: current.stat, reportedGain: current.reportedGain };
        return { ...contradiction };
      }
      if (current.stat !== expectedStat || sameResult(baseline, current)) {
        ambiguous = true;
        return { status: 'ambiguous' };
      }
      delivered = current;
      return { status: 'fresh', stat: current.stat, reportedGain: current.reportedGain };
    }
  };
}

module.exports = { nativeResult, captureNativeResult };
