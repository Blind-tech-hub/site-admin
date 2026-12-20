// Reads an APK in the browser: the zip, then AndroidManifest.xml inside it,
// then the package name, version name, version code and minimum Android
// version. Nothing is uploaded to read these; the file stays in the page until
// the person chooses Upload.

const u16 = (view, at) => view.getUint16(at, true);
const u32 = (view, at) => view.getUint32(at, true);

async function inflateRaw(bytes) {
  if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot unpack the APK. Use Chrome, Edge or Firefox.');
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// Pull one file out of a zip, by name.
export async function readZipEntry(file, wanted) {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  let eocd = -1;
  const lowest = Math.max(0, bytes.length - 66000);
  for (let at = bytes.length - 22; at >= lowest; at -= 1) {
    if (u32(view, at) === 0x06054b50) { eocd = at; break; }
  }
  if (eocd === -1) throw new Error('That file is not a zip, so it is not an APK.');
  const count = u16(view, eocd + 10);
  let at = u32(view, eocd + 16);
  for (let i = 0; i < count; i += 1) {
    if (u32(view, at) !== 0x02014b50) break;
    const method = u16(view, at + 10);
    const compressedSize = u32(view, at + 20);
    const nameLength = u16(view, at + 28);
    const extraLength = u16(view, at + 30);
    const commentLength = u16(view, at + 32);
    const localAt = u32(view, at + 42);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    if (name === wanted) {
      const localNameLength = u16(view, localAt + 26);
      const localExtraLength = u16(view, localAt + 28);
      const dataAt = localAt + 30 + localNameLength + localExtraLength;
      const data = bytes.subarray(dataAt, dataAt + compressedSize);
      if (method === 0) return data;
      if (method === 8) return inflateRaw(data);
      throw new Error(`The manifest inside that APK is packed in a way this page cannot read (method ${method}).`);
    }
    at += 46 + nameLength + extraLength + commentLength;
  }
  throw new Error('That APK has no AndroidManifest.xml inside it.');
}

function stringPool(view, at) {
  const size = u32(view, at + 4);
  const count = u32(view, at + 8);
  const flags = u32(view, at + 16);
  const stringsStart = u32(view, at + 20);
  const utf8 = (flags & (1 << 8)) !== 0;
  const out = [];
  const base = at + stringsStart;
  for (let i = 0; i < count; i += 1) {
    const offset = u32(view, at + 28 + i * 4);
    let p = base + offset;
    if (utf8) {
      p += 1;
      if (view.getUint8(p - 1) & 0x80) p += 1;
      let length = view.getUint8(p);
      p += 1;
      if (length & 0x80) {
        length = ((length & 0x7f) << 8) | view.getUint8(p);
        p += 1;
      }
      out.push(new TextDecoder().decode(new Uint8Array(view.buffer, view.byteOffset + p, length)));
    } else {
      let length = view.getUint16(p, true);
      p += 2;
      if (length & 0x8000) {
        length = ((length & 0x7fff) << 16) | view.getUint16(p, true);
        p += 2;
      }
      let text = '';
      for (let c = 0; c < length; c += 1) text += String.fromCharCode(view.getUint16(p + c * 2, true));
      out.push(text);
    }
  }
  return { strings: out, next: at + size };
}

// Walk the binary XML. Calls back for each start element with its attributes.
function walkXml(bytes, onElement) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 8;
  let strings = null;
  while (at + 8 <= bytes.length) {
    const type = u16(view, at);
    const size = u32(view, at + 4);
    if (!size) break;
    if (type === 0x0001) {
      const pool = stringPool(view, at);
      strings = pool.strings;
    } else if (type === 0x0102 && strings) {
      const nameIndex = u32(view, at + 20);
      const attributeStart = u16(view, at + 24);
      const attributeSize = u16(view, at + 26);
      const attributeCount = u16(view, at + 28);
      const attrs = {};
      for (let i = 0; i < attributeCount; i += 1) {
        const a = at + 16 + attributeStart + i * attributeSize;
        const aName = u32(view, a + 4);
        const raw = u32(view, a + 8);
        const valueType = view.getUint8(a + 15);
        const data = u32(view, a + 16);
        let value;
        if (raw !== 0xffffffff && strings[raw] !== undefined) value = strings[raw];
        else if (valueType === 0x03 && strings[data] !== undefined) value = strings[data];
        else value = data;
        attrs[strings[aName]] = value;
      }
      if (onElement(strings[nameIndex], attrs) === false) return;
    }
    at += size;
  }
}

export async function readApkFacts(file) {
  const manifest = await readZipEntry(file, 'AndroidManifest.xml');
  let facts = null;
  let minSdk = 0;
  walkXml(manifest, (name, attrs) => {
    if (name === 'manifest' && !facts) {
      facts = {
        package: attrs.package || '',
        versionName: attrs.versionName == null ? '' : String(attrs.versionName),
        versionCode: Number(attrs.versionCode) || 0,
      };
    }
    if (name === 'uses-sdk') {
      const value = Number(attrs.minSdkVersion);
      if (value) minSdk = value;
    }
  });
  if (!facts) throw new Error('That APK has a manifest this page could not read.');
  return { ...facts, minSdk, size: file.size };
}
