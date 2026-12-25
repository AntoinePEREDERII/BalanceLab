// License policy of .claude/rules/clean-room.md, applied to SPDX expressions.

/** Preferred first: when a package offers a choice, the first match is the one we use. */
export const ALLOWED = [
  'MIT',
  'ISC',
  'BSD-3-Clause',
  'BSD-2-Clause',
  'Zlib',
  'Apache-2.0',
  'MPL-2.0',
  // Outside the standard list: accepted by docs/adr/0006-third-party-licenses.md.
  'Unicode-3.0',
  '0BSD',
];

/**
 * Licenses we use a package under, or null when the expression allows none.
 * Handles AND, OR, parentheses and the old "MIT/Apache-2.0" form of crates.io.
 */
export function chooseLicenses(expression) {
  const tokens = expression.replaceAll('/', ' OR ').match(/\(|\)|[^\s()]+/g) ?? [];
  let index = 0;

  function parseAtom() {
    const token = tokens[index++];
    if (token === '(') {
      const inner = parseOr();
      if (tokens[index++] !== ')') throw new Error(`Unbalanced license expression: ${expression}`);
      return inner;
    }
    if (token === undefined || [')', 'AND', 'OR', 'WITH'].includes(token)) {
      throw new Error(`Cannot parse the license expression: ${expression}`);
    }
    if (tokens[index] === 'WITH') {
      // An exception makes it another license: it needs its own entry in ALLOWED.
      const exception = tokens[index + 1];
      index += 2;
      return accept(`${token} WITH ${exception}`);
    }
    return accept(token);
  }
  function parseAnd() {
    let left = parseAtom();
    while (tokens[index] === 'AND') {
      index++;
      const right = parseAtom();
      left = left === null || right === null ? null : [...new Set([...left, ...right])];
    }
    return left;
  }
  function parseOr() {
    let left = parseAnd();
    while (tokens[index] === 'OR') {
      index++;
      left = better(left, parseAnd());
    }
    return left;
  }

  const chosen = parseOr();
  if (index !== tokens.length) {
    throw new Error(`Cannot parse the license expression: ${expression}`);
  }
  return chosen;
}

function accept(license) {
  return ALLOWED.includes(license) ? [license] : null;
}

function better(a, b) {
  if (a === null) return b;
  if (b === null) return a;
  const rank = (licenses) => Math.max(...licenses.map((license) => ALLOWED.indexOf(license)));
  return rank(b) < rank(a) ? b : a;
}
