/**
 * pdf-text.js — dependency-free PDF text extraction.
 *
 * Used by the DSH file-filling plugin to read text out of PDFs without any
 * external tool (no pdftotext, no npm packages). Only Node built-ins are used
 * (`node:zlib` for FlateDecode streams).
 *
 * Scope / strategy
 * ----------------
 * This is a *pragmatic* extractor tuned for the PDFs produced by Word, WPS and
 * Chrome/Edge "print to PDF":
 *
 *   1. Scan every `obj ... endobj` object and every `stream ... endstream`
 *      payload, inflating `FlateDecode` (and decoding `ASCIIHexDecode` /
 *      `ASCII85Decode`). Image and other exotic filters are skipped silently.
 *   2. Expand `/Type /ObjStm` object streams so fonts / page dictionaries that
 *      live inside compressed object streams are still visible.
 *   3. Follow `/Type /Page` objects and their `/Contents` streams to walk pages
 *      in document order.
 *   4. Parse the text operators `Tj`, `TJ`, `'`, `"` and the positioning
 *      operators `Td`, `TD`, `T*`, `Tm`, using the text matrix Y coordinate to
 *      decide where line and paragraph breaks belong.
 *   5. Decode strings through each font's `/ToUnicode` CMap (`beginbfchar` /
 *      `beginbfrange`), including 2-byte CID codes (Identity-H). When a font has
 *      no usable CMap we fall back to UTF-8 / Latin-1 / WinAnsi for 1-byte fonts
 *      and report a warning for 2-byte CID fonts instead of inventing characters.
 *
 * Everything is defensive: malformed input must never throw. On a file that is
 * not a PDF at all the function returns `{ text: '', pages: 0, warning }`.
 *
 * Known limitations (documented on purpose, not bugs to rediscover):
 *   - Text drawn inside Form XObjects (`/Subtype /Form`) is not visited.
 *   - Text rendered as vector outlines / scanned images yields no text.
 *   - Encrypted PDFs are not decrypted (only empty/owner-password streams that
 *     happen to be readable are processed).
 *   - Vertical (rotated) text and right-to-left scripts are read in content
 *     stream order, which may not match visual order.
 *   - CID text without `/ToUnicode` cannot be mapped to Unicode at all.
 */

import zlib from 'node:zlib';

/* -------------------------------------------------------------------------- */
/* Public constants                                                           */
/* -------------------------------------------------------------------------- */

export const MAX_PAGES = 300;
export const MAX_CHARS = 2_000_000;

export const PDF_TEXT_WARNINGS = Object.freeze({
  UNPARSEABLE: '无法解析该 PDF 文件',
  MISSING_TOUNICODE: '部分字体缺少 ToUnicode 映射，提取文本可能不完整',
  NO_TEXT: '未在页面内容中提取到文本（可能是扫描件或图片型 PDF）',
});

/** Hard ceiling for a single decoded stream (protects against zip bombs). */
const MAX_STREAM_BYTES = 32 * 1024 * 1024;
/** Hard ceiling for the total number of bytes we are willing to decompress. */
const MAX_TOTAL_DECODED_BYTES = 128 * 1024 * 1024;

/* -------------------------------------------------------------------------- */
/* Public API                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Extract readable text from a PDF file.
 *
 * @param {Buffer|Uint8Array|ArrayBuffer|string} buffer PDF bytes.
 * @param {object} [options]
 * @param {number} [options.maxPages=300] Maximum number of pages to visit.
 * @param {number} [options.maxChars=2000000] Maximum number of characters to return.
 * @param {number} [options.kerningSpaceThreshold=100] In a `TJ` array, a kerning
 *   value <= -threshold is rendered as a space (PDF units are 1/1000 em).
 * @returns {{ text: string, pages: number, warning?: string, truncated?: boolean }}
 */
export function extractPdfText(buffer, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const maxPages = clampInt(opts.maxPages, 1, MAX_PAGES, MAX_PAGES);
  const maxChars = clampInt(opts.maxChars, 1, MAX_CHARS, MAX_CHARS);
  const kerningSpaceThreshold = clampInt(opts.kerningSpaceThreshold, 1, 10000, 100);

  try {
    const buf = toBuffer(buffer);
    if (!buf || buf.length < 8) return unparseable();

    // The %PDF header may be preceded by a few junk bytes, so look at the head.
    const head = buf.subarray(0, Math.min(buf.length, 1024)).toString('latin1');
    if (head.indexOf('%PDF') === -1) return unparseable();

    const doc = scanDocument(buf);
    if (!doc) return unparseable();

    return buildResult(doc, { maxPages, maxChars, kerningSpaceThreshold });
  } catch {
    // Never throw: any unexpected failure degrades to "unparseable".
    return unparseable();
  }
}

export default extractPdfText;

/* -------------------------------------------------------------------------- */
/* Small helpers                                                              */
/* -------------------------------------------------------------------------- */

function unparseable() {
  return { text: '', pages: 0, warning: PDF_TEXT_WARNINGS.UNPARSEABLE };
}

function toBuffer(input) {
  if (Buffer.isBuffer(input)) return input;
  if (input instanceof Uint8Array) {
    return Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  }
  if (input instanceof ArrayBuffer) return Buffer.from(input);
  if (typeof input === 'string') return Buffer.from(input, 'latin1');
  return null;
}

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

function intFromDict(dict, key) {
  if (!dict) return NaN;
  const m = new RegExp(`/${key}\\s+(\\d+)`).exec(dict);
  return m ? Number(m[1]) : NaN;
}

/* -------------------------------------------------------------------------- */
/* Byte-level decoders                                                        */
/* -------------------------------------------------------------------------- */

/** Inflate a zlib stream, tolerating truncated data and raw deflate. */
function inflateData(data) {
  const opts = { finishFlush: zlib.constants.Z_SYNC_FLUSH };
  try {
    return zlib.inflateSync(data, opts);
  } catch {
    /* try the next strategy */
  }
  try {
    return zlib.inflateRawSync(data, opts);
  } catch {
    /* try the next strategy */
  }
  // Some producers prepend a stray EOL before the zlib header.
  for (let skip = 1; skip <= 2 && skip < data.length; skip++) {
    try {
      return zlib.inflateSync(data.subarray(skip), opts);
    } catch {
      /* keep trying */
    }
  }
  return null;
}

function asciiHexDecode(data) {
  const s = data.toString('latin1');
  let hex = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '>') break;
    if (
      (ch >= '0' && ch <= '9') ||
      (ch >= 'a' && ch <= 'f') ||
      (ch >= 'A' && ch <= 'F')
    ) {
      hex += ch;
    }
  }
  if (hex.length % 2 === 1) hex += '0';
  return Buffer.from(hex, 'hex');
}

function ascii85Decode(data) {
  const out = [];
  let tuple = 0;
  let count = 0;
  for (let i = 0; i < data.length; i++) {
    const c = data[i];
    if (c === 0x7e) break; // '~' ends the payload
    if (c === 0x20 || (c >= 0x09 && c <= 0x0d) || c === 0x00) continue;
    if (c === 0x7a && count === 0) {
      out.push(0, 0, 0, 0); // 'z' is four zero bytes
      continue;
    }
    if (c < 0x21 || c > 0x75) continue;
    tuple = tuple * 85 + (c - 0x21);
    count++;
    if (count === 5) {
      out.push((tuple >>> 24) & 0xff, (tuple >>> 16) & 0xff, (tuple >>> 8) & 0xff, tuple & 0xff);
      tuple = 0;
      count = 0;
    }
  }
  if (count > 1) {
    for (let i = count; i < 5; i++) tuple = tuple * 85 + 84;
    const bytes = [(tuple >>> 24) & 0xff, (tuple >>> 16) & 0xff, (tuple >>> 8) & 0xff, tuple & 0xff];
    out.push.apply(out, bytes.slice(0, count - 1));
  }
  return Buffer.from(out);
}

/* -------------------------------------------------------------------------- */
/* Document scanning                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Build the document model: object map, decoded stream cache, font tables and
 * the ordered list of pages.
 */
function scanDocument(buf) {
  const text = buf.toString('latin1');
  const objects = new Map(); // object number -> record, in file order
  scanObjects(text, objects);
  expandObjectStreams(buf, text, objects);

  const doc = {
    buf,
    text,
    objects,
    decodeCache: new Map(),
    decodedBytes: 0,
    budgetExceeded: false,
    fonts: null,
  };
  doc.fonts = buildFontTable(objects);

  const pages = collectPages(objects);
  doc.pages = pages;
  return doc;
}

/**
 * Walk every `N G obj` in the file. For stream objects the payload bounds are
 * resolved via `/Length` when it is a direct integer, otherwise by searching for
 * the `endstream` keyword. Scanning resumes after the payload so that binary
 * data can never be mistaken for object syntax.
 */
function scanObjects(text, objects) {
  const objRe = /(\d{1,10})\s+(\d{1,5})\s+obj\b/g;
  const textLen = text.length;
  let m;

  while ((m = objRe.exec(text)) !== null) {
    const num = Number(m[1]);
    const gen = Number(m[2]);
    const bodyStart = objRe.lastIndex;
    if (bodyStart >= textLen) break;

    const streamIdx = text.indexOf('stream', bodyStart);
    const endobjIdx = text.indexOf('endobj', bodyStart);
    const isStream =
      streamIdx !== -1 &&
      (endobjIdx === -1 || streamIdx < endobjIdx) &&
      !(streamIdx >= 3 && text.slice(streamIdx - 3, streamIdx) === 'end');

    const rec = {
      num,
      gen,
      dictText: '',
      isStream: false,
      dataStart: 0,
      dataEnd: 0,
      fromObjStm: false,
    };

    if (isStream) {
      rec.isStream = true;
      rec.dictText = text.slice(bodyStart, streamIdx);

      let pos = streamIdx + 'stream'.length;
      if (text[pos] === '\r') {
        pos++;
        if (text[pos] === '\n') pos++;
      } else if (text[pos] === '\n') {
        pos++;
      }
      rec.dataStart = pos;

      const declared = intFromDict(rec.dictText, 'Length');
      const declaredOk =
        Number.isFinite(declared) &&
        !/\/Length\s+\d+\s+\d+\s+R/.test(rec.dictText) &&
        pos + declared <= textLen;
      const indirect = /\/Length\s+(\d+)\s+(\d+)\s+R/.exec(rec.dictText);
      if (indirect) rec.lengthRef = Number(indirect[1]);

      let end = -1;
      if (declaredOk) {
        const candidate = pos + declared;
        // Confirm the declared length really lands on `endstream`.
        if (/^\s*endstream/.test(text.slice(candidate, candidate + 32))) {
          end = candidate;
        }
      }
      if (end === -1) {
        const esIdx = text.indexOf('endstream', pos);
        if (esIdx !== -1) {
          end = esIdx;
          // Trim the EOL that belongs to the delimiter, not to the payload.
          if (text[end - 1] === '\n') end--;
          if (text[end - 1] === '\r') end--;
        } else {
          // Truncated file: consume the rest, bounded by the declared length.
          end = Math.min(textLen, pos + (declaredOk ? declared : textLen - pos));
        }
      }

      rec.dataEnd = Math.max(pos, Math.min(end, textLen));
      objRe.lastIndex = Math.min(textLen, rec.dataEnd + 'endstream'.length);
    } else {
      const end = endobjIdx !== -1 ? endobjIdx : Math.min(textLen, bodyStart + 65536);
      rec.dictText = text.slice(bodyStart, end);
      objRe.lastIndex = end;
    }

    // Later definitions of the same object number win (incremental updates).
    objects.set(num, rec);
  }

  // A second pass for streams whose /Length is an indirect reference: the length
  // object may appear after the stream, so it can only be resolved now.
  for (const rec of objects.values()) {
    if (!rec.isStream || rec.lengthRef === undefined) continue;
    const lengthRec = objects.get(rec.lengthRef);
    if (!lengthRec) continue;
    const m2 = /^\s*(\d+)/.exec(lengthRec.dictText || '');
    if (!m2) continue;
    const length = Number(m2[1]);
    const candidate = rec.dataStart + length;
    if (candidate > textLen) continue;
    // Only trust the indirect length when `endstream` really follows it.
    if (/^\s*endstream/.test(text.slice(candidate, candidate + 32))) {
      rec.dataEnd = candidate;
    }
  }
}

/**
 * Decode a stream payload applying its `/Filter` chain.
 *
 * @returns {Buffer|null} decoded bytes, or null when the filter chain cannot be
 *   handled here (images, JPX, JBIG2, ...).
 */
function decodeStreamData(buf, rec, doc) {
  if (!rec || !rec.isStream) return null;
  const cached = doc.decodeCache.get(rec.num);
  if (cached !== undefined) return cached;

  let result = null;
  try {
    const filters = parseFilterNames(rec.dictText);
    let data = buf.subarray(rec.dataStart, rec.dataEnd);

    for (const name of filters) {
      if (name === 'FlateDecode' || name === 'Fl') {
        data = inflateData(data);
        if (!data) {
          data = null;
          break;
        }
      } else if (name === 'ASCIIHexDecode' || name === 'AHx') {
        data = asciiHexDecode(data);
      } else if (name === 'ASCII85Decode' || name === 'A85') {
        data = ascii85Decode(data);
      } else if (name === 'Crypt') {
        continue; // identity crypt filter
      } else {
        // DCTDecode / JPXDecode / CCITTFaxDecode / JBIG2Decode / RunLengthDecode:
        // never text content, skip gracefully.
        data = null;
        break;
      }
    }

    if (data && data.length > MAX_STREAM_BYTES) data = null;
    if (data && doc.decodedBytes + data.length <= MAX_TOTAL_DECODED_BYTES) {
      doc.decodedBytes += data.length;
      result = data;
    } else if (data) {
      // Decompression budget exhausted: report it instead of silently losing text.
      doc.budgetExceeded = true;
      result = null;
    }
  } catch {
    result = null;
  }

  doc.decodeCache.set(rec.num, result);
  return result;
}

function parseFilterNames(dictText) {
  const m = /\/Filter\s*(\[[^\]]*\]|\/[A-Za-z0-9#]+)/.exec(dictText || '');
  if (!m) return [];
  const names = [];
  const re = /\/([A-Za-z0-9#]+)/g;
  let n;
  while ((n = re.exec(m[1])) !== null) names.push(n[1]);
  return names;
}

/** Expand `/Type /ObjStm` containers into the object map. */
function expandObjectStreams(buf, text, objects) {
  const doc = { decodeCache: new Map(), decodedBytes: 0 };
  const containers = [];
  for (const rec of objects.values()) {
    if (rec.isStream && /\/Type\s*\/ObjStm\b/.test(rec.dictText)) containers.push(rec);
  }

  for (const container of containers) {
    const data = decodeStreamData(buf, container, doc);
    if (!data) continue;
    const s = data.toString('latin1');
    const n = intFromDict(container.dictText, 'N');
    const first = intFromDict(container.dictText, 'First');
    if (!Number.isFinite(n) || !Number.isFinite(first) || first < 0 || first > s.length) continue;

    const header = s.slice(0, first);
    const pairs = [];
    const pairRe = /(\d+)\s+(\d+)/g;
    let p;
    while ((p = pairRe.exec(header)) !== null && pairs.length < n) {
      pairs.push([Number(p[1]), Number(p[2])]);
    }

    for (let i = 0; i < pairs.length; i++) {
      const [num, offset] = pairs[i];
      if (objects.has(num)) continue;
      const start = first + offset;
      if (start < 0 || start > s.length) continue;
      const end = i + 1 < pairs.length ? first + pairs[i + 1][1] : s.length;
      objects.set(num, {
        num,
        gen: 0,
        dictText: s.slice(start, Math.max(start, end)),
        isStream: false,
        dataStart: 0,
        dataEnd: 0,
        fromObjStm: true,
      });
    }
  }
}

/** Collect `/Type /Page` dictionaries in file order with their content refs. */
function collectPages(objects) {
  const pages = [];
  for (const rec of objects.values()) {
    const dict = rec.dictText || '';
    if (!/\/Type\s*\/Page\b/.test(dict)) continue; // excludes /Pages via \b
    const refs = [];
    const arr = /\/Contents\s*\[([\s\S]*?)\]/.exec(dict);
    if (arr) {
      for (const r of arr[1].matchAll(/(\d+)\s+\d+\s+R/g)) refs.push(Number(r[1]));
    } else {
      const one = /\/Contents\s+(\d+)\s+\d+\s+R/.exec(dict);
      if (one) refs.push(Number(one[1]));
    }
    pages.push({ objNum: rec.num, contentRefs: refs });
  }
  return pages;
}

/* -------------------------------------------------------------------------- */
/* Fonts and ToUnicode CMaps                                                  */
/* -------------------------------------------------------------------------- */

function buildFontTable(objects) {
  const byNum = new Map();
  const resources = new Map(); // resource name (no slash) -> font object number

  for (const rec of objects.values()) {
    const dict = rec.dictText || '';
    if (!dict) continue;

    if (/\/Type\s*\/Font\b/.test(dict) || /\/BaseFont\b/.test(dict)) {
      const tu = /\/ToUnicode\s+(\d+)\s+\d+\s+R/.exec(dict);
      const subtype = (/\/Subtype\s*\/([A-Za-z0-9]+)/.exec(dict) || [])[1] || '';
      const font = {
        num: rec.num,
        subtype,
        baseFont: (/\/BaseFont\s*\/([^\s/\[\]<>()]+)/.exec(dict) || [])[1] || '',
        twoByte:
          subtype === 'Type0' ||
          /\/Encoding\s*\/Identity-[HV]/.test(dict) ||
          /\/CIDFontType[02]\b/.test(dict),
        toUnicodeNum: tu ? Number(tu[1]) : null,
        cmap: null,
        cmapParsed: false,
      };
      // `/Encoding 12 0 R` pointing at an Identity CMap stream also means 2-byte.
      if (!font.twoByte) {
        const encRef = /\/Encoding\s+(\d+)\s+\d+\s+R/.exec(dict);
        if (encRef) {
          const encObj = objects.get(Number(encRef[1]));
          if (encObj && /\/CMapName\s*\/Identity-[HV]/.test(encObj.dictText || '')) {
            font.twoByte = true;
          }
        }
      }
      byNum.set(rec.num, font);
    }
  }

  // Resource dictionaries: `/Font << /F1 5 0 R /F2 6 0 R >>`.
  const resourceText = scanTextOf(objects);
  const fontDictRe = /\/Font\s*<<([\s\S]*?)>>/g;
  let m;
  while ((m = fontDictRe.exec(resourceText)) !== null) {
    const entryRe = /\/([^\s/\[\]<>()]+)\s+(\d+)\s+\d+\s+R/g;
    let e;
    while ((e = entryRe.exec(m[1])) !== null) {
      resources.set(e[1], Number(e[2]));
    }
  }

  // Fallback font: if the document has exactly one font with a ToUnicode map we
  // use it when a content stream references an unknown resource name.
  let cmapFont = null;
  let cmapFontCount = 0;
  for (const font of byNum.values()) {
    if (font.toUnicodeNum !== null) {
      cmapFontCount++;
      cmapFont = font;
    }
  }

  return {
    byNum,
    resources,
    fallbackFont: cmapFontCount === 1 ? cmapFont : null,
    objects,
  };
}

/**
 * Concatenate the dictionaries we know about, used as the search space for
 * `/Font << ... >>` resource lookups. Objects found in object streams are
 * included too, which keeps resource discovery working on compressed PDFs.
 */
function scanTextOf(objects) {
  const parts = [];
  for (const rec of objects.values()) {
    if (rec.dictText && rec.dictText.indexOf('/Font') !== -1) parts.push(rec.dictText);
  }
  return parts.join('\n');
}

/** Resolve a `/F1` resource name to its font record. */
function resolveFont(name, ctx) {
  const fontTable = ctx.fonts;
  if (!fontTable) return null;
  const key = name.startsWith('/') ? name.slice(1) : name;
  const num = fontTable.resources.get(key);
  if (num !== undefined) {
    const font = fontTable.byNum.get(num);
    if (font) return font;
  }
  return fontTable.fallbackFont || null;
}

/** Lazily parse (and cache) a font's ToUnicode CMap. */
function getFontCmap(font, ctx) {
  if (!font || font.cmapParsed) return font ? font.cmap : null;
  font.cmapParsed = true;
  font.cmap = null;
  if (font.toUnicodeNum === null) return null;
  const rec = ctx.objects.get(font.toUnicodeNum);
  if (!rec || !rec.isStream) return null;
  const data = decodeStreamData(ctx.buf, rec, ctx);
  if (!data) return null;
  font.cmap = parseToUnicodeCMap(data.toString('latin1'));
  return font.cmap;
}

/**
 * Parse a ToUnicode CMap. Supports `beginbfchar`/`endbfchar` and
 * `beginbfrange`/`endbfrange` (both the single destination and the array form).
 */
function parseToUnicodeCMap(cmapText) {
  const map = new Map();
  let codeLength = 1;

  const bfcharRe = /beginbfchar([\s\S]*?)endbfchar/g;
  let block;
  while ((block = bfcharRe.exec(cmapText)) !== null) {
    const pairRe = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]*)>/g;
    let pair;
    while ((pair = pairRe.exec(block[1])) !== null) {
      const codeBytes = Math.ceil(pair[1].length / 2);
      if (codeBytes >= 2) codeLength = Math.max(codeLength, 2);
      map.set(parseInt(pair[1], 16), hexToUnicode(pair[2]));
    }
  }

  const bfrangeRe = /beginbfrange([\s\S]*?)endbfrange/g;
  while ((block = bfrangeRe.exec(cmapText)) !== null) {
    const entryRe = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(?:<([0-9A-Fa-f]*)>|\[([\s\S]*?)\])/g;
    let entry;
    while ((entry = entryRe.exec(block[1])) !== null) {
      const lo = parseInt(entry[1], 16);
      const hi = parseInt(entry[2], 16);
      if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi < lo) continue;
      if (Math.ceil(entry[1].length / 2) >= 2) codeLength = Math.max(codeLength, 2);

      if (entry[3] !== undefined) {
        const base = hexToUnicode(entry[3]);
        const span = Math.min(hi - lo, 0xffff);
        for (let i = 0; i <= span; i++) map.set(lo + i, incrementLastUnit(base, i));
      } else if (entry[4] !== undefined) {
        const items = [];
        const itemRe = /<([0-9A-Fa-f]*)>/g;
        let item;
        while ((item = itemRe.exec(entry[4])) !== null) items.push(hexToUnicode(item[1]));
        for (let i = 0; i < items.length; i++) map.set(lo + i, items[i]);
      }
    }
  }

  return { map, codeLength };
}

/** Decode a big-endian hex string of UTF-16BE code units. */
function hexToUnicode(hex) {
  if (!hex) return '';
  if (hex.length <= 2) return String.fromCharCode(parseInt(hex, 16) || 0);
  let out = '';
  for (let i = 0; i + 4 <= hex.length; i += 4) {
    out += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16));
  }
  if (hex.length % 4 === 2) {
    out += String.fromCharCode(parseInt(hex.slice(-2), 16));
  }
  return out;
}

/** Increment the last UTF-16 code unit of a string (bfrange destination). */
function incrementLastUnit(value, delta) {
  if (!value) return '';
  const units = value.split('');
  const last = units[units.length - 1].charCodeAt(0) + delta;
  if (last > 0xffff) return value;
  units[units.length - 1] = String.fromCharCode(last);
  return units.join('');
}

/* -------------------------------------------------------------------------- */
/* Content stream tokenizer                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Tokenize a decoded content stream.
 *
 * Token shapes:
 *   { t: 'num', v: number }
 *   { t: 'str', v: string }        // bytes as a latin1 string
 *   { t: 'name', v: string }
 *   { t: 'arr', v: token[] }
 *   { t: 'op', v: string }
 */
function tokenizeContent(src) {
  const tokens = [];
  const n = src.length;
  let i = 0;

  while (i < n) {
    const ch = src[i];

    if (ch === ' ' || ch === '\n' || ch === '\r' || ch === '\t' || ch === '\f' || ch === '\0') {
      i++;
      continue;
    }

    if (ch === '%') {
      while (i < n && src[i] !== '\n' && src[i] !== '\r') i++;
      continue;
    }

    if (ch === '(') {
      const r = readLiteralString(src, i);
      tokens.push({ t: 'str', v: r.value });
      i = r.end;
      continue;
    }

    if (ch === '<') {
      if (src[i + 1] === '<') {
        i = skipBalancedDict(src, i);
        continue;
      }
      const r = readHexString(src, i);
      tokens.push({ t: 'str', v: r.value });
      i = r.end;
      continue;
    }

    if (ch === '[') {
      const r = readArray(src, i);
      tokens.push({ t: 'arr', v: r.value });
      i = r.end;
      continue;
    }

    if (ch === ']' || ch === ')' || ch === '>' || ch === '}' || ch === '{') {
      i++;
      continue;
    }

    if (ch === '/') {
      let j = i + 1;
      while (j < n && !isDelimiter(src[j])) j++;
      tokens.push({ t: 'name', v: decodePdfName(src.slice(i + 1, j)) });
      i = j;
      continue;
    }

    if (ch === '"' || ch === "'") {
      tokens.push({ t: 'op', v: ch });
      i++;
      continue;
    }

    if ((ch >= '0' && ch <= '9') || ch === '-' || ch === '+' || ch === '.') {
      let j = i;
      while (j < n && /[0-9+\-.]/.test(src[j])) j++;
      const raw = src.slice(i, j);
      const value = Number(raw);
      if (raw && Number.isFinite(value)) tokens.push({ t: 'num', v: value });
      i = j;
      continue;
    }

    // Operator: a run of regular characters (letters), optionally with `*`.
    let j = i;
    while (j < n && /[A-Za-z]/.test(src[j])) j++;
    if (j === i) {
      i++; // unknown byte, ignore
      continue;
    }
    if (src[j] === '*') j++;
    const op = src.slice(i, j);
    tokens.push({ t: 'op', v: op });
    i = j;

    // Inline images carry binary data; jump over it to `EI`.
    if (op === 'BI') {
      const eiRe = /(^|[\s\0])EI(?=[\s\0]|$)/g;
      eiRe.lastIndex = i;
      const found = eiRe.exec(src);
      i = found ? eiRe.lastIndex : n;
    }
  }

  return tokens;
}

function isDelimiter(ch) {
  return (
    ch === ' ' ||
    ch === '\n' ||
    ch === '\r' ||
    ch === '\t' ||
    ch === '\f' ||
    ch === '\0' ||
    ch === '(' ||
    ch === ')' ||
    ch === '<' ||
    ch === '>' ||
    ch === '[' ||
    ch === ']' ||
    ch === '{' ||
    ch === '}' ||
    ch === '/' ||
    ch === '%'
  );
}

function decodePdfName(name) {
  if (name.indexOf('#') === -1) return name;
  return name.replace(/#([0-9A-Fa-f]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

/** Read a PDF literal string, handling escapes and balanced parentheses. */
function readLiteralString(src, start) {
  const bytes = [];
  let i = start + 1;
  let depth = 1;

  while (i < src.length) {
    const ch = src[i];

    if (ch === '\\') {
      i++;
      const esc = src[i];
      if (esc === undefined) break;
      switch (esc) {
        case 'n': bytes.push(10); i++; break;
        case 'r': bytes.push(13); i++; break;
        case 't': bytes.push(9); i++; break;
        case 'b': bytes.push(8); i++; break;
        case 'f': bytes.push(12); i++; break;
        case '(': bytes.push(40); i++; break;
        case ')': bytes.push(41); i++; break;
        case '\\': bytes.push(92); i++; break;
        case '\r':
          i++;
          if (src[i] === '\n') i++;
          break;
        case '\n':
          i++;
          break;
        default:
          if (esc >= '0' && esc <= '7') {
            let oct = '';
            while (oct.length < 3 && src[i] >= '0' && src[i] <= '7') {
              oct += src[i];
              i++;
            }
            bytes.push(parseInt(oct, 8) & 0xff);
          } else {
            bytes.push(esc.charCodeAt(0) & 0xff);
            i++;
          }
      }
      continue;
    }

    if (ch === '(') {
      depth++;
      bytes.push(40);
      i++;
      continue;
    }

    if (ch === ')') {
      depth--;
      i++;
      if (depth === 0) break;
      bytes.push(41);
      continue;
    }

    bytes.push(ch.charCodeAt(0) & 0xff);
    i++;
  }

  return { value: Buffer.from(bytes).toString('latin1'), end: i };
}

/** Read a `<...>` hex string; the result is a latin1 string of decoded bytes. */
function readHexString(src, start) {
  let i = start + 1;
  let hex = '';
  while (i < src.length && src[i] !== '>') {
    const ch = src[i];
    if (
      (ch >= '0' && ch <= '9') ||
      (ch >= 'a' && ch <= 'f') ||
      (ch >= 'A' && ch <= 'F')
    ) {
      hex += ch;
    }
    i++;
  }
  if (src[i] === '>') i++;
  if (hex.length % 2 === 1) hex += '0';
  return { value: Buffer.from(hex, 'hex').toString('latin1'), end: i };
}

function readArray(src, start) {
  const items = [];
  let i = start + 1;
  while (i < src.length) {
    const ch = src[i];
    if (ch === ']') {
      i++;
      break;
    }
    if (ch === ' ' || ch === '\n' || ch === '\r' || ch === '\t' || ch === '\f' || ch === '\0') {
      i++;
      continue;
    }
    if (ch === '(') {
      const r = readLiteralString(src, i);
      items.push({ t: 'str', v: r.value });
      i = r.end;
      continue;
    }
    if (ch === '<') {
      if (src[i + 1] === '<') {
        i = skipBalancedDict(src, i);
        continue;
      }
      const r = readHexString(src, i);
      items.push({ t: 'str', v: r.value });
      i = r.end;
      continue;
    }
    if (ch === '[') {
      const r = readArray(src, i);
      items.push({ t: 'arr', v: r.value });
      i = r.end;
      continue;
    }
    if (ch === '/') {
      let j = i + 1;
      while (j < src.length && !isDelimiter(src[j])) j++;
      items.push({ t: 'name', v: decodePdfName(src.slice(i + 1, j)) });
      i = j;
      continue;
    }
    let j = i;
    while (j < src.length && /[0-9+\-.]/.test(src[j])) j++;
    if (j > i) {
      const value = Number(src.slice(i, j));
      if (Number.isFinite(value)) items.push({ t: 'num', v: value });
      i = j;
      continue;
    }
    i++; // unexpected character inside an array
  }
  return { value: items, end: i };
}

function skipBalancedDict(src, start) {
  let i = start;
  let depth = 0;
  while (i < src.length) {
    if (src[i] === '<' && src[i + 1] === '<') {
      depth++;
      i += 2;
      continue;
    }
    if (src[i] === '>' && src[i + 1] === '>') {
      depth--;
      i += 2;
      if (depth <= 0) return i;
      continue;
    }
    i++;
  }
  return i;
}

/* -------------------------------------------------------------------------- */
/* Text sink and normalization                                                */
/* -------------------------------------------------------------------------- */

/**
 * Collects text fragments and honours pending line / paragraph breaks, so that
 * repeated trailing breaks never produce leading or runaway blank lines.
 */
class TextSink {
  constructor() {
    this.parts = [];
    this.last = '';
    this.pendingBreaks = 0;
  }

  hasContent() {
    return this.parts.length > 0;
  }

  breakLine(count = 1) {
    if (!this.last) return; // no leading breaks
    this.pendingBreaks = Math.max(this.pendingBreaks, count);
  }

  write(text) {
    if (!text) return;
    if (this.pendingBreaks > 0) {
      this.parts.push('\n'.repeat(this.pendingBreaks));
      this.pendingBreaks = 0;
    }
    this.parts.push(text);
    this.last = text[text.length - 1];
  }

  space() {
    if (!this.last || this.pendingBreaks > 0) return;
    if (this.last === ' ' || this.last === '\n') return;
    this.parts.push(' ');
    this.last = ' ';
  }

  toString() {
    return this.parts.join('');
  }
}

const CJK_RANGE = '\\u2E80-\\u9FFF\\u3000-\\u303F\\uF900-\\uFAFF\\uFE30-\\uFE4F\\uFF00-\\uFFEF';
const CJK_CHAR_RE = new RegExp(`[${CJK_RANGE}]`);
const CJK_SPACE_RE = new RegExp(`([${CJK_RANGE}])[ \\t]+(?=[${CJK_RANGE}])`, 'g');

/**
 * Normalize a page's raw text: deterministic newlines, collapsed runs of
 * spaces, and no spaces injected between CJK glyphs (which would otherwise make
 * Chinese text unsearchable when a producer emits per-glyph positioning).
 */
function normalizeText(raw) {
  let text = raw.replace(/\r\n?/g, '\n');
  text = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ');
  text = text.replace(/[\u00A0\u3000]/g, ' ');
  text = text.replace(/[ \t]+/g, ' ');
  text = text.replace(/ *\n */g, '\n');
  text = text.replace(CJK_SPACE_RE, '$1');
  text = text.replace(/\n{3,}/g, '\n\n');
  return text.trim();
}

/* -------------------------------------------------------------------------- */
/* Content stream interpretation                                              */
/* -------------------------------------------------------------------------- */

const WIN_ANSI_OVERRIDES = {
  0x80: '€', 0x82: '‚', 0x83: 'ƒ', 0x84: '„', 0x85: '…', 0x86: '†', 0x87: '‡',
  0x88: 'ˆ', 0x89: '‰', 0x8a: 'Š', 0x8b: '‹', 0x8c: 'Œ', 0x8e: 'Ž',
  0x91: '‘', 0x92: '’', 0x93: '“', 0x94: '”', 0x95: '•', 0x96: '–',
  0x97: '—', 0x98: '˜', 0x99: '™', 0x9a: 'š', 0x9b: '›', 0x9c: 'œ',
  0x9e: 'ž', 0x9f: 'Ÿ',
};

/** Latin-1 / WinAnsi single-byte fallback used when no CMap is available. */
function fallbackChar(code) {
  const override = WIN_ANSI_OVERRIDES[code];
  return override !== undefined ? override : String.fromCharCode(code);
}

function decodeUtf16Be(bytes, start) {
  let out = '';
  for (let i = start; i + 1 < bytes.length; i += 2) {
    out += String.fromCharCode((bytes.charCodeAt(i) << 8) | bytes.charCodeAt(i + 1));
  }
  return out;
}

/**
 * Decode bytes that have no usable CMap.
 *
 * Some untagged producers write UTF-8 straight into strings of a simple font,
 * so a byte string that is valid UTF-8 with non-ASCII content is decoded as
 * UTF-8; everything else falls back to Latin-1 / WinAnsi.
 */
function decodeFallbackBytes(bytes) {
  let hasHighByte = false;
  for (let i = 0; i < bytes.length; i++) {
    if (bytes.charCodeAt(i) >= 0x80) {
      hasHighByte = true;
      break;
    }
  }
  if (hasHighByte) {
    try {
      const utf8 = new TextDecoder('utf-8', { fatal: true }).decode(
        Buffer.from(bytes, 'latin1'),
      );
      if (/[^\u0000-\u007f]/.test(utf8)) return utf8;
    } catch {
      // Not valid UTF-8: fall through to the single-byte mapping.
    }
  }
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += fallbackChar(bytes.charCodeAt(i));
  return out;
}

/**
 * Decode the bytes of a shown string into Unicode using the font's CMap.
 *
 * Behaviour:
 *   - UTF-16BE strings (leading FE FF) decode directly.
 *   - 2-byte (CID / Identity-H) fonts decode 2 bytes at a time; a missing code
 *     produces no output and is counted as a CMap miss.
 *   - 1-byte fonts decode byte by byte with a Latin-1/WinAnsi (or UTF-8) fallback.
 */
function decodeTextBytes(bytes, font, ctx) {
  const cmap = getFontCmap(font, ctx);

  if (cmap && cmap.map.size > 0) {
    const { map, codeLength } = cmap;
    let out = '';
    let pendingFallback = ''; // run of unmapped single bytes, decoded at the end
    let i = 0;

    while (i < bytes.length) {
      let advance = 0;
      let mapped;

      if (codeLength >= 2 && i + 1 < bytes.length) {
        const code = (bytes.charCodeAt(i) << 8) | bytes.charCodeAt(i + 1);
        mapped = map.get(code);
        if (mapped !== undefined) {
          out += decodeFallbackBytes(pendingFallback);
          pendingFallback = '';
          out += mapped;
          advance = 2;
        }
      }

      if (advance === 0) {
        mapped = map.get(bytes.charCodeAt(i));
        if (mapped !== undefined) {
          out += decodeFallbackBytes(pendingFallback);
          pendingFallback = '';
          out += mapped;
          advance = 1;
        }
      }

      if (advance === 0) {
        if (font && font.twoByte) {
          // A CID we cannot map: emitting Latin-1 here would fabricate text.
          ctx.stats.cidMissing++;
          ctx.stats.cidTotal++;
          advance = 2;
        } else {
          pendingFallback += bytes[i];
          advance = 1;
        }
      } else if (font && font.twoByte) {
        ctx.stats.cidTotal++;
      }

      i += advance;
    }
    return out + decodeFallbackBytes(pendingFallback);
  }

  if (font && font.twoByte) {
    ctx.stats.cidMissing += Math.floor(bytes.length / 2);
    ctx.stats.cidTotal += Math.floor(bytes.length / 2);
    return '';
  }

  return decodeFallbackBytes(bytes);
}

/**
 * Interpret a decoded content stream, appending the extracted text to `sink`.
 */
function interpretContentStream(src, sink, ctx) {
  const tokens = tokenizeContent(src);
  const state = {
    font: null,
    fontSize: 12, // raw `/F1 12 Tf` size
    tmScale: 1, // scale factor carried by `Tm` (some producers use Tf 1 + Tm 12)
    leading: 0,
    lineX: 0, // current line-matrix translation (text space)
    lineY: 0,
    posY: 0, // y of the last positioned baseline, for line/paragraph detection
    blockEnded: false,
    lineGap: 0, // last observed line-to-line distance, for paragraph detection
  };
  const stack = [];

  /** Font size as it actually appears on the page. */
  const effectiveSize = () => Math.max(1, Math.abs(state.fontSize) * (state.tmScale || 1));

  /** Emit a shown string, breaking the line first when a block just ended. */
  const show = (bytes) => {
    if (!bytes) return;
    if (state.blockEnded) {
      sink.breakLine(1);
      state.blockEnded = false;
    }
    const text =
      bytes.length >= 2 && bytes.charCodeAt(0) === 0xfe && bytes.charCodeAt(1) === 0xff
        ? decodeUtf16Be(bytes, 2)
        : decodeTextBytes(bytes, state.font, ctx);
    if (text) sink.write(text);
  };

  /**
   * Move the text position to (x, y) in text space and decide line breaks.
   *
   * Vertical moves become line breaks; a move clearly larger than the normal
   * line pitch (or than 1.9x the effective font size) becomes a paragraph break.
   * Both thresholds are relative because producers use line spacings from 1.1x
   * to 1.8x, and because some of them scale text through `Tm` instead of `Tf`.
   *
   * A horizontal `Td` is *not* turned into a space on purpose: producers such as
   * Chrome/Skia emit `Td <run-width>` between runs of the same line (the value is
   * the advance of the text just drawn, not a gap), so any threshold on `dx`
   * would split words. Word separators are carried by space glyphs inside the
   * strings and by `TJ` kerning, both handled elsewhere.
   */
  const setPosition = (x, y) => {
    // Any explicit positioning means the next line break (if any) is decided by
    // the coordinates below, not by the previous BT/ET block boundary.
    state.blockEnded = false;
    const size = effectiveSize();
    const dy = y - state.posY;
    if (Math.abs(dy) > Math.max(2, size * 0.4)) {
      const isParagraph = Math.abs(dy) > Math.max(size * 1.9, state.lineGap * 1.55);
      sink.breakLine(isParagraph ? 2 : 1);
      if (!isParagraph) state.lineGap = Math.abs(dy);
    }
    state.lineX = x;
    state.lineY = y;
    state.posY = y;
  };

  /** `T*`, `'` and `"` advance one line using the current leading. */
  const nextLine = () => {
    const size = effectiveSize();
    const leading = Math.abs(state.leading) > 0.01 ? state.leading : -size * 1.2;
    sink.breakLine(1);
    state.blockEnded = false;
    state.lineY += leading;
    state.posY = state.lineY;
    if (state.lineGap === 0) state.lineGap = Math.abs(leading);
  };

  const numAt = (index) => {
    const tok = stack[index];
    return tok && tok.t === 'num' ? tok.v : NaN;
  };

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.t !== 'op') {
      stack.push(tok);
      continue;
    }

    switch (tok.v) {
      case 'Tf': {
        const nameTok = stack[0];
        if (nameTok && nameTok.t === 'name') {
          state.font = resolveFont(nameTok.v, ctx);
        }
        const size = numAt(1);
        if (Number.isFinite(size) && size !== 0) state.fontSize = Math.abs(size);
        break;
      }

      case 'TL': {
        const leading = numAt(0);
        if (Number.isFinite(leading)) state.leading = leading;
        break;
      }

      case 'Td':
      case 'TD': {
        const tx = numAt(0);
        const ty = numAt(1);
        if (Number.isFinite(tx) && Number.isFinite(ty)) {
          // `Td` is relative to the *current* line matrix. Many producers emit a
          // fresh `BT` per line and then a Td with the absolute position, so the
          // matrix must be tracked instead of assuming device-space deltas.
          setPosition(state.lineX + tx, state.lineY + ty);
          if (tok.v === 'TD') state.leading = -ty;
        }
        break;
      }

      case 'Tm': {
        const a = numAt(0);
        const b = numAt(1);
        const c = numAt(2);
        const d = numAt(3);
        const e = numAt(4);
        const f = numAt(5);
        if ([a, b, c, d, e, f].every((v) => Number.isFinite(v))) {
          // Some producers (Word, Chrome, LaTeX) scale text through the matrix,
          // so remember the scale to compare gaps against a real font size.
          const scale = Math.hypot(a, b) || Math.hypot(c, d) || 1;
          state.tmScale = scale > 0.01 ? scale : 1;

          const dx = e - state.lineX;
          const size = effectiveSize();
          // A fresh absolute position *on the same line* means a new text block
          // (Chrome starts one per table cell / run), so treat a visible gap as
          // a word gap. `Td` is deliberately excluded: Skia uses it for the
          // advance of the run it just drew, which is not a gap.
          if (Math.abs(f - state.posY) <= Math.max(2, size * 0.4) && dx > size * 0.6) {
            sink.space();
          }
          setPosition(e, f);
        }
        break;
      }

      case 'T*': {
        nextLine();
        break;
      }

      case 'Tj': {
        const str = stack[0];
        if (str && str.t === 'str') show(str.v);
        break;
      }

      case 'TJ': {
        const arr = stack[0];
        if (arr && arr.t === 'arr') {
          for (const item of arr.v) {
            if (item.t === 'str') {
              show(item.v);
            } else if (item.t === 'num') {
              // Large negative kerning stands in for an explicit space.
              if (item.v <= -ctx.kerningSpaceThreshold) sink.space();
            }
          }
        }
        break;
      }

      case "'": {
        nextLine();
        const str = stack[0];
        if (str && str.t === 'str') show(str.v);
        break;
      }

      case '"': {
        nextLine();
        const str = stack[2];
        if (str && str.t === 'str') show(str.v);
        break;
      }

      case 'ET':
        if (sink.hasContent()) state.blockEnded = true;
        break;

      case 'BT':
        // `BT` resets the text/line matrix to the identity. `posY` intentionally
        // survives so the first line of the next block can be compared with the
        // last line of the previous one.
        state.lineX = 0;
        state.lineY = 0;
        break;

      default:
        // Drawing / state operators (q, Q, cm, re, f, Do, gs, Tc, Tw, Tz, ...)
        // do not affect extracted text.
        break;
    }

    stack.length = 0;
  }
}

/* -------------------------------------------------------------------------- */
/* Page walk & result assembly                                                */
/* -------------------------------------------------------------------------- */

/** Fallback page list when the page tree is unreadable: content-like streams. */
function collectFallbackPages(doc) {
  const pages = [];
  for (const rec of doc.objects.values()) {
    if (!rec.isStream) continue;
    const dict = rec.dictText || '';
    if (/\/Subtype\s*\/Image\b/.test(dict)) continue;
    if (/\/Type\s*\/(?:Font|Metadata|ObjStm|XRef|XObject|Pattern)\b/.test(dict)) continue;
    if (/\/Subtype\s*\/(?:Form|Image|Type1C|CIDFontType0C|OpenType)\b/.test(dict)) continue;
    const data = decodeStreamData(doc.buf, rec, doc);
    if (!data) continue;
    const sample = data.subarray(0, Math.min(data.length, 4096)).toString('latin1');
    if (!/\bBT\b/.test(sample) && !/\bTj\b/.test(sample) && !/\bTJ\b/.test(sample)) continue;
    pages.push({ objNum: rec.num, contentRefs: [rec.num] });
  }
  return pages;
}

function buildResult(doc, cfg) {
  const ctx = {
    buf: doc.buf,
    objects: doc.objects,
    fonts: doc.fonts,
    decodeCache: doc.decodeCache,
    // Keep the running byte budget shared with the scanner.
    get decodedBytes() {
      return doc.decodedBytes;
    },
    set decodedBytes(value) {
      doc.decodedBytes = value;
    },
    kerningSpaceThreshold: cfg.kerningSpaceThreshold,
    stats: { cidMissing: 0, cidTotal: 0 },
  };

  let targets = doc.pages;
  if (!targets || targets.length === 0) targets = collectFallbackPages(doc);

  const pageTexts = [];
  let pagesSeen = 0;
  let truncated = false;
  let totalChars = 0;

  for (const page of targets) {
    if (pagesSeen >= cfg.maxPages) {
      truncated = true;
      break;
    }
    pagesSeen++;

    const sink = new TextSink();
    for (const ref of page.contentRefs) {
      const rec = doc.objects.get(ref);
      if (!rec || !rec.isStream) continue;
      const data = decodeStreamData(doc.buf, rec, doc);
      if (!data) continue;
      interpretContentStream(data.toString('latin1'), sink, ctx);
    }

    const pageText = normalizeText(sink.toString());
    if (pageText) {
      pageTexts.push(pageText);
      totalChars += pageText.length;
    }
    if (totalChars >= cfg.maxChars) {
      truncated = true;
      break;
    }
  }

  let text = pageTexts.join('\n');
  if (text.length > cfg.maxChars) {
    text = text.slice(0, cfg.maxChars);
    truncated = true;
  }
  if (doc.budgetExceeded) truncated = true;

  const warnings = [];
  const missRatio = ctx.stats.cidTotal > 0 ? ctx.stats.cidMissing / ctx.stats.cidTotal : 0;
  if (ctx.stats.cidMissing >= 3 || missRatio > 0.05) {
    warnings.push(PDF_TEXT_WARNINGS.MISSING_TOUNICODE);
  }
  if (!text) warnings.push(PDF_TEXT_WARNINGS.NO_TEXT);

  const result = { text, pages: pagesSeen };
  if (warnings.length > 0) result.warning = warnings.join('；');
  if (truncated) result.truncated = true;
  return result;
}
