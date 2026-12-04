// Russian name normalisation. Port of worldplay/data/textnorm.py (rules in worldplay/data/README.md § Normalisation):
// uppercase, Ё -> Е, keep only А..Я (32 letters, Й/Ъ/Ь kept); hyphens, spaces, apostrophes, dots are dropped.
const NON = /[^А-Я]+/g;

export const fold = (s) => String(s ?? '').toUpperCase().replace(/Ё/g, 'Е');
export const norm = (s) => fold(s).replace(NON, '');

/** Offsets in norm(s) where a word begins ("Рио-де-Жанейро" -> [0, 3, 5]). */
export function wordStarts(s) {
  const out = [];
  let pos = 0;
  for (const part of fold(s).split(NON)) {
    if (part) {
      out.push(pos);
      pos += part.length;
    }
  }
  return out;
}

/** '1 буква', '3 буквы', '5 букв', '21 буква' (port of clue_features.letters_ru). */
export function lettersRu(n) {
  let w;
  if (n % 10 === 1 && n % 100 !== 11) w = 'буква';
  else if (n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14)) w = 'буквы';
  else w = 'букв';
  return `${n} ${w}`;
}

// Latin keys -> ЙЦУКЕН positions (same table as acrostic/ui-lab/app.js LATIN).
export const LATIN = {
  q: 'Й', w: 'Ц', e: 'У', r: 'К', t: 'Е', y: 'Н', u: 'Г', i: 'Ш', o: 'Щ', p: 'З', '[': 'Х', ']': 'Ъ',
  a: 'Ф', s: 'Ы', d: 'В', f: 'А', g: 'П', h: 'Р', j: 'О', k: 'Л', l: 'Д', ';': 'Ж', "'": 'Э',
  z: 'Я', x: 'Ч', c: 'С', v: 'М', b: 'И', n: 'Т', m: 'Ь', ',': 'Б', '.': 'Ю', '`': 'Е'
};

/** Map Latin-layout keystrokes to Cyrillic; other characters pass through. */
export function fromLatinKeys(s) {
  let out = '';
  for (const ch of s) out += LATIN[ch.toLowerCase()] ?? ch;
  return out;
}
