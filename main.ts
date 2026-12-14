// Fastest Top-10 Word Frequency Sprint in Node — Node 22, standard library only.
//
// Reads the single test case from $MAKEFUN_INPUT_DIR/<id>.in (fallback /input),
// writes the top 10 most frequent words to $MAKEFUN_OUTPUT_DIR/<id>.out
// (fallback /output), one "<word> <count>" line each, sorted by count
// descending, then word lexicographically ascending. Fewer than 10 distinct
// words: output all of them.
//
// Speed notes (CPU time is the score, one CPU, Node startup included):
// - One pass over the raw Buffer; no per-word string or object allocation.
//   Words are keyed in an open-addressing hash table (typed arrays) by a
//   32-bit djb2 hash computed while scanning, with a byte-exact comparison
//   only on a hash hit. No Map, no full sort: a single linear pass keeps
//   the best 10, then sorts just 10.
// - Only node:fs is imported; no regex, no split, no per-word substring.
// - A plain Map would break on the word "constructor"; this table cannot.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const inputDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

// The grader mounts exactly one *.in file in the input directory.
const names = readdirSync(inputDir);
let inName = '';
for (let i = 0; i < names.length; i++) {
  if (names[i].endsWith('.in')) { inName = names[i]; break; }
}
if (!inName) throw new Error('no .in file in ' + inputDir);
const id = inName.slice(0, -3);

const buf = readFileSync(inputDir + '/' + inName);
const len = buf.length;

// Open-addressing table: hash / word start / word end / count, indexed by
// hash & mask. Word bytes live in buf; only offsets are stored.
let cap = 1 << 20, mask = cap - 1;
let occ = new Uint8Array(cap);
let ha = new Uint32Array(cap);
let sa = new Uint32Array(cap);
let ea = new Uint32Array(cap);
let na = new Uint32Array(cap);
let distinct = 0;

function grow() {
  const ncap = cap << 1, nmask = ncap - 1;
  const nocc = new Uint8Array(ncap);
  const nha = new Uint32Array(ncap);
  const nsa = new Uint32Array(ncap);
  const nea = new Uint32Array(ncap);
  const nna = new Uint32Array(ncap);
  for (let i = 0; i < cap; i++) {
    if (!occ[i]) continue;
    let j = ha[i] & nmask;
    while (nocc[j]) j = (j + 1) & nmask;
    nocc[j] = 1; nha[j] = ha[i]; nsa[j] = sa[i]; nea[j] = ea[i]; nna[j] = na[i];
  }
  cap = ncap; mask = nmask;
  occ = nocc; ha = nha; sa = nsa; ea = nea; na = nna;
}

function countWord(s, e, h) {
  let j = h & mask;
  for (;;) {
    if (!occ[j]) {
      occ[j] = 1; ha[j] = h; sa[j] = s; ea[j] = e; na[j] = 1;
      if (++distinct > (cap * 0.7 | 0)) grow();
      return;
    }
    if (ha[j] === h && ea[j] - sa[j] === e - s) {
      let same = true;
      const bs = sa[j];
      for (let k = 0; k < e - s; k++) {
        if (buf[bs + k] !== buf[s + k]) { same = false; break; }
      }
      if (same) { na[j]++; return; }
    }
    j = (j + 1) & mask;
  }
}

// Words are lowercase a-z; anything else separates them.
let h = 5381, start = -1;
for (let i = 0; i < len; i++) {
  const c = buf[i];
  if (c >= 97 && c <= 122) {
    if (start < 0) { start = i; h = 5381; }
    h = (((h << 5) + h) + c) >>> 0;
  } else if (start >= 0) {
    countWord(start, i, h);
    start = -1;
  }
}
if (start >= 0) countWord(start, len, h);

// Keep the best 10 in one linear pass (count desc, word asc).
const cmpWord = (a, b) => {
  const la = a.e - a.s, lb = b.e - b.s, n = la < lb ? la : lb;
  for (let k = 0; k < n; k++) {
    const d = buf[a.s + k] - buf[b.s + k];
    if (d) return d;
  }
  return la - lb;
};
const better = (a, b) => (a.n !== b.n ? a.n > b.n : cmpWord(a, b) < 0);
const top = [];
for (let i = 0; i < cap; i++) {
  if (!occ[i]) continue;
  const e = { s: sa[i], e: ea[i], n: na[i] };
  if (top.length < 10) {
    top.push(e);
  } else {
    let worst = 0;
    for (let k = 1; k < 10; k++) {
      if (better(top[worst], top[k])) worst = k;
    }
    if (better(e, top[worst])) top[worst] = e;
  }
}
top.sort((a, b) => (b.n - a.n) || cmpWord(a, b));

let out = '';
for (let i = 0; i < top.length; i++) {
  out += buf.toString('latin1', top[i].s, top[i].e) + ' ' + top[i].n + '\n';
}
writeFileSync(outputDir + '/' + id + '.out', out);
