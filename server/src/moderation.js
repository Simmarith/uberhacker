const { RegExpMatcher, englishDataset, englishRecommendedTransformers } = require('obscenity');
const streetTypes = require('street-types');

const english = englishDataset.build();
const languageFilter = new RegExpMatcher({
  ...english,
  ...englishRecommendedTransformers,
});

// Each socket owns its rate limits and mute. Only approved messages enter
// the room log. Rejection notices never include the submitted text.
const MAX_MESSAGE_LEN = 240;
const SHORT_WINDOW_MS = 10_000;
const SHORT_WINDOW_MAX = 4;
const LONG_WINDOW_MS = 60_000;
const LONG_WINDOW_MAX = 12;
const DUP_WINDOW_MS = 45_000;

const INVISIBLE_RE = /[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/gu;
const COMBINING_RE = /\p{M}/gu;

// Common homoglyphs (Cyrillic/Greek/fullwidth)
const CONFUSABLES = {
  а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', у: 'y', х: 'x', і: 'i', ј: 'j', к: 'k', т: 't', м: 'm', н: 'h',
  α: 'a', ε: 'e', ο: 'o', ρ: 'p', τ: 't', ν: 'v', ι: 'i',
  ѕ: 's', ԁ: 'd', ɡ: 'g', ӏ: 'l', η: 'n',
};
const LEET = {
  '9': 'g', '6': 'g', '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '@': 'a', '$': 's', '!': 'i', '|': 'i',
};

// Web TLDs and shorteners commonly abused in chat spam/phishing.
// Intentionally excludes `.exe` / `.log` / `.js` so game talk like `calc.exe` passes.
const URL_PROTO_RE = /\b(?:https?:\/\/|ftp:\/\/|www\.)\S+/i;
const DOMAIN_RE =
  /(?:^|[\s([{"'<>])(?:[a-z0-9](?:[a-z0-9-]{0,40}[a-z0-9])?\.)+(?:com|net|org|io|gg|me|co|xyz|ru|cn|tk|ml|ga|cf|gq|top|vip|click|link|site|online|shop|store|club|live|fun|app|dev|tv|cc|ly|to|gl|is|ai|pro|info|biz|us|uk|de|fr|nl|pl|br|in|au|ca)(?:\/[^\s]*)?(?=$|[\s)\]}"'.,!?;:])/i;
const OBFUSCATED_LINK_RE =
  /\b[a-z0-9-]{2,}\s*(?:\[\s*dot\s*\]|\(\s*dot\s*\)|\{\s*dot\s*\}|\s+dot\s+)\s*(?:com|net|org|io|gg|me|xyz|ru|co|ly|to|app|tv)\b/i;
const INVITE_PLATFORM_RE = /\b(?:discord\.gg|t\.me|telegram\.me|wa\.me|bit\.ly|tinyurl|shorturl|rb\.gy|cutt\.ly|linktr\.ee)\b/i;

// Crypto wallets & classic scam lures
const CRYPTO_WALLET_RE = /\b(?:0x[a-f0-9]{38,42}|bc1[a-z0-9]{25,60}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})\b/;
const SCAM_PHRASE_RE =
  /\b(?:free\s+(?:nitro|robux|vbucks|crypto|btc|eth|usdt|skins|money|gift\s*card)|airdrop\s+claim|claim\s+(?:your\s+)?(?:reward|bonus|airdrop|prize)|seed\s+phrase|private\s+key\s+giveaway|send\s+(?:btc|eth|usdt|sol)|double\s+your\s+(?:btc|eth|crypto|money)|guaranteed\s+profit|dm\s+me\s+(?:for|to)\s+(?:earn|make|buy|promo)|whatsapp\s*\+?\d|telegram\s*@\w+|onlyfans|sugar\s*daddy|crypto\s+signals|forex\s+signals|click\s+my\s+bio|check\s+my\s+profile\s+link)\b/i;

// Supplement the English preset with the game's existing abuse rules, including
// phrases and variants outside the preset. Apply these to whole words.
const SLUR_PATTERNS = [
  /\bn[i1l]+g+[e3a4]+r+s?\b/i,
  /\bn[i1l]+g+a+s?\b/i,
  /\bf[a4]+g+[o0]+t+s?\b/i,
  /\bk[i1l]+k+[e3]+s?\b/i,
  /\bch[i1l]+n+k+s?\b/i,
  /\bsp[i1l]+c+s?\b/i,
  /\bw[e3]+t+b[a4]+c+k+s?\b/i,
  /\btr[a4]+n+n+(?:y|ies)\b/i,
  /\br[e3]+t[a4]+r+d+(?:ed|s)?\b/i,
];

const OTHER_ABUSE_PATTERNS = [
  /\bc[u]+n+t+s?\b/i,
  /\bwh[o0]+r+[e3]+s?\b/i,
  /\bk+y+s+\b/i,
  /\bkill\s+your\s*self\b/i,
  /\bgo\s+die\b/i,
  /\bheil\s+hitler\b/i,
  /\bwhite\s+power\b/i,
  /\bcp\s+(?:links?|mega|trade)\b/i,
];

// Reserved / impersonation handle prefixes
const RESERVED_HANDLE_RE = /^(?:\[?(?:system|admin|mod|moderator|staff|server|root_admin|cpu)\]?)$/i;

// Check exact words too. The preset's patterns cover variants but do not
// always match their own source word, especially when split across tokens.
const allowedPhrases = new Set(english.whitelistedTerms);
const operatorWords = new Set(String(process.env.CHAT_BLOCKLIST || '')
  .split(',')
  .map(word => canonicalize(fold(word)).replace(/[^a-z]/g, ''))
  .filter(word => word.length >= 2));
const blockedWords = new Set();
for (const { id } of english.blacklistedTerms) {
  const { phraseMetadata } = englishDataset.getPayloadWithPhraseMetadata({ termId: id });
  blockedWords.add(phraseMetadata.originalWord.replace(/\s/g, ''));
}

function cleanText(raw) {
  return raw.replace(INVISIBLE_RE, ch => /\s/u.test(ch) ? ' ' : '').replace(/\s+/gu, ' ').trim();
}

// Preserve digits for addresses, links and contact details. Only apply leet
// substitutions in a second pass for the language filter.
function fold(raw) {
  return raw.normalize('NFKD').replace(COMBINING_RE, '').toLowerCase()
    .replace(/[^\x00-\x7f]/gu, ch => CONFUSABLES[ch] || ch);
}

function mapLeet(text) {
  return text.replace(/[013456789@$!|]/g, ch => LEET[ch]);
}

function canonicalize(text) {
  return mapLeet(text).replace(/(.)\1{2,}/gu, '$1$1');
}

// Ranges use UTF-16 offsets in the folded string. A match from the general
// profanity preset alone is censored without adding a strike.
function languageMatches(raw) {
  const folded = fold(raw);
  const ranges = languageFilter.getAllMatches(folded).map(m => [m.startIndex, m.endIndex + 1]);
  let severe = false;
  // Leet substitutions preserve offsets. Collapse repeated letters only
  // after the matching tokens have been located.
  const leet = mapLeet(folded);
  for (const form of new Set([folded, leet])) {
    const tokens = [...form.matchAll(/[a-z]+/g)];
    const words = tokens.map(m => m[0].replace(/(.)\1{2,}/g, '$1$1'));
    const plain = words.join(' ');
    const phraseRules = OTHER_ABUSE_PATTERNS.filter(re => re.test(plain));
    for (let i = 0; i < words.length; i++) {
      let joined = '';
      for (let j = i; j < words.length && joined.length < 24; j++) {
        joined += words[j];
        const slur = operatorWords.has(joined) || SLUR_PATTERNS.some(re => re.test(joined));
        const otherAbuse = OTHER_ABUSE_PATTERNS.some(re => re.test(joined));
        if (!slur && !otherAbuse) {
          if (!blockedWords.has(joined) && !phraseRules.length) continue;
          const phrase = words.slice(i, j + 1).join(' ');
          const blockedPhrase = phraseRules.some(re => re.exec(phrase)?.[0] === phrase);
          if (!blockedPhrase && (!blockedWords.has(joined) || allowedPhrases.has(phrase))) continue;
        }
        severe ||= slur;
        ranges.push([tokens[i].index, tokens[j].index + tokens[j][0].length]);
      }
    }
  }
  return { ranges, severe };
}

function containsSevereContent(raw) {
  return languageMatches(raw).ranges.length > 0;
}

function censor(text, ranges) {
  // Accents, ligatures and emoji can change length during normalization.
  // Map matches back to the original characters to preserve the rest verbatim.
  const mask = new Uint8Array(fold(text).length);
  for (const [start, end] of ranges) mask.fill(1, start, end);
  let offset = 0;
  let result = '';
  let hiding = false;
  for (const ch of text) {
    const next = offset + fold(ch).length;
    const hidden = next === offset ? hiding : mask.subarray(offset, next).includes(1);
    if (!hidden) result += ch;
    else if (!hiding) result += '***';
    hiding = hidden;
    offset = next;
  }
  return result;
}

// The USPS list includes terms like "port" and "points" that are common
// game vocabulary. Exclude ambiguous abbreviations and score terminology.
const STREET_TYPES = new Set(['close']);
for (const { suffix, standardAbbr, abbrs } of streetTypes) {
  for (const variant of [suffix, standardAbbr, ...abbrs]) {
    STREET_TYPES.add(variant.trim().toLowerCase());
  }
}
for (const term of ['is', 'un', 'dm', 'br', 'bg', 'point', 'points', 'pt', 'pts', 'port', 'ports', 'key', 'keys']) {
  STREET_TYPES.delete(term);
}
const HOUSE_NUMBER = /^(?:\d{1,6}[a-z]?|one|two|three|four|five|six|seven|eight|nine|ten)$/;
const POST_BOX = /\b(?:p *o|post office) *box *\d+\b/;
const STREET_PREFIX = /^(?:rue|avenue|boulevard|chemin|calle|avenida|via|rua|strasse|platz)$/;
const ADDRESS_CONTEXT = /\b(?:(?:home|my|your|his|her|their) address (?:is )?|lives? at )\d/;
const COMPACT_STREET = /^(?:broadway|[a-z]{2,}(?:street|avenue|road|lane|boulevard|drive|court|terrace|parkway))$/;
const GAME_WORD = /^(?:in|was|is|so|no|to|more|games?|rounds?|points?|wins?|players?|bots?)$/;
const CONTACT_EMAIL = /[\w.+-]+\s*(?:@|\(at\)|\[at\])\s*[\w-]+(?:\s*(?:\.|\[dot\]|\(dot\))\s*[\w-]+)+/i;
const PHONE = /(?:^|[^\d.])(?:\+\d{1,3}[ .-]?)?(?:\(\d{3}\)|(?![01]{10}\b)\d{3})[ .-]?\d{3}[ .-]?\d{4}(?!\d)|(?:^|\s)\+(?:\d[ ()-]?){9,14}\d\b/;

function containsAddress(text) {
  const plain = text.replace(/[^\p{L}\d]+/gu, ' ').trim();
  if (POST_BOX.test(plain) || ADDRESS_CONTEXT.test(plain)) return true;
  if (/\b\d{1,6} (?:highway|hwy|route|rte) \d/.test(plain)) return true;
  if (/\b\d{1,6}[a-z]{3,}(?:st|ave|rd|blvd|dr|ln|ct|way)\b/.test(plain)) return true;
  const words = plain.replace(/(\d)(?=[a-z]{3})/g, '$1 ').split(' ');
  for (let i = 0; i < words.length; i++) {
    if (!HOUSE_NUMBER.test(words[i])) continue;
    if (COMPACT_STREET.test(words[i + 1])) return true;
    if (/^\d/.test(words[i])) {
      const before = words.slice(Math.max(0, i - 6), i);
      if (i >= 2 && STREET_TYPES.has(words[i - 1]) && !GAME_WORD.test(words[i - 2])
        && !/^(?:run|pass|try|go|close|well)$/.test(words[i - 1])) return true;
      if (before.some(word => STREET_PREFIX.test(word)) || STREET_PREFIX.test(words[i + 1])) return true;
      if (/(?:strasse|straße|platz|weg)$/.test(words[i - 1])) return true;
    }
    for (let j = i + 1; j < words.length && j <= i + 7; j++) {
      if (GAME_WORD.test(words[j])) break;
      if (j === i + 1) continue; // Require at least one street name token.
      if (STREET_TYPES.has(words[j])) return true;
      if (words[j].length === 1) {
        let suffix = words[j];
        for (let k = j + 1; words[k]?.length === 1 && k < j + 10; k++) {
          suffix += words[k];
          if (STREET_TYPES.has(suffix)) return true;
        }
      }
    }
  }
  return false;
}

function contentError(raw) {
  const text = fold(raw);
  if (containsAddress(text) || CONTACT_EMAIL.test(text) || PHONE.test(text)) {
    return 'Keep addresses and contact details out of chat.';
  }
  const links = text.replace(/\s*(?:\[\.\]|。|\.)\s*/g, '.');
  if (URL_PROTO_RE.test(links) || DOMAIN_RE.test(links) || OBFUSCATED_LINK_RE.test(links)
    || INVITE_PLATFORM_RE.test(links)) {
    return 'Links are not allowed in room chat.';
  }
  if (CRYPTO_WALLET_RE.test(raw) || SCAM_PHRASE_RE.test(text) || SCAM_PHRASE_RE.test(canonicalize(text))) {
    return 'Message blocked by the scam filter.';
  }
  return null;
}

class AutoModerator {
  constructor() {
    this.recent = [];
    this.abuseTimes = [];
    this.mutedUntil = 0;
  }

  moderateHandle(raw) {
    const cleaned = typeof raw === 'string' ? cleanText(raw.slice(0, 100).replace(/[<>]/g, '')) : '';
    const name = cleaned.slice(0, 20);
    if (!name) return { ok: true, name: 'anon', changed: false };
    if ((name.match(COMBINING_RE) || []).length > 3 || RESERVED_HANDLE_RE.test(fold(name)) || contentError(name)
      || containsSevereContent(name) || (cleaned !== name && (contentError(cleaned) || containsSevereContent(cleaned)))) {
      const fallback = 'player_' + Math.floor(100 + Math.random() * 900);
      return { ok: false, name: fallback, changed: true, error: 'Handle not allowed — assigned a temporary handle.' };
    }
    return { ok: true, name, changed: false };
  }

  checkRoomMessage(raw, room, now = Date.now()) {
    if (now < this.mutedUntil) {
      const seconds = Math.ceil((this.mutedUntil - now) / 1000);
      return { ok: false, error: 'Chat temporarily muted. Try again in ' + seconds + 's.' };
    }
    if (typeof raw !== 'string' || raw.length > MAX_MESSAGE_LEN) {
      return { ok: false, error: `Send a message of up to ${MAX_MESSAGE_LEN} characters.` };
    }
    const text = cleanText(raw);
    if (!text) return { ok: false, error: 'Message is empty.' };

    this.recent = this.recent.filter(m => now - m.time < LONG_WINDOW_MS);
    const burst = this.recent.filter(m => now - m.time < SHORT_WINDOW_MS);
    if (burst.length >= SHORT_WINDOW_MAX || this.recent.length >= LONG_WINDOW_MAX) {
      return { ok: false, error: 'Too many messages. Please slow down.' };
    }
    if ((text.match(COMBINING_RE) || []).length > 8 || /([^01])\1{8,}/u.test(text)) {
      return { ok: false, error: 'Avoid excessive repeated characters.' };
    }
    // Also check short fragments sent by the same player within this room.
    const fragments = burst.filter(m => m.room === room && m.text.length <= 40).map(m => m.text);
    const prefix = fragments.length ? fragments.join(' ') + ' ' : '';
    const error = contentError(text) || (prefix && contentError(prefix + text));
    if (error) return { ok: false, error };

    const matches = languageMatches(text);
    if (prefix) {
      const boundary = fold(prefix).length;
      const combined = languageMatches(prefix + text);
      for (const [start, end] of combined.ranges) {
        if (start < boundary && end > boundary) {
          matches.ranges.push([0, end - boundary]);
          matches.severe ||= combined.severe;
        }
      }
    }
    if (matches.severe) {
      this.abuseTimes = this.abuseTimes.filter(time => now - time < LONG_WINDOW_MS);
      this.abuseTimes.push(now);
      if (this.abuseTimes.length > 3) {
        this.mutedUntil = now + 30_000;
        this.abuseTimes = [];
        return { ok: false, error: 'Chat muted for 30s after repeated abusive language.' };
      }
    }

    const censored = matches.ranges.length > 0;
    const visible = censored ? censor(text, matches.ranges) : text;
    const norm = fold(visible).replace(/[^\p{L}\d]/gu, '');
    if (!censored && norm.length >= 4 && this.recent.some(m => m.room === room && m.norm === norm && now - m.time < DUP_WINDOW_MS)) {
      return { ok: false, error: 'Please avoid repeating messages.' };
    }
    this.recent.push({ room, time: now, norm, text: visible });
    return censored ? { ok: true, text: visible, censored: true } : { ok: true, text };
  }
}

module.exports = { AutoModerator, containsSevereContent };
