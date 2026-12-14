// Minimal ZIP reader for Office documents (.docx, .xlsx, .odt): reads the central directory and inflates
// the requested entries. Enough for documents uploaded from the admin panel; no dependency needed.
const zlib = require('zlib');

const MAX_ENTRY = 64 * 1024 * 1024;

function entries(buffer) {
  // End of central directory record: signature 0x06054b50, searched from the end (comment up to 64 KB).
  let eocd = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 22 - 0xffff); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('NOT_ZIP');
  const total = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  const list = new Map();
  for (let n = 0; n < total; n++) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== 0x02014b50) throw new Error('BAD_ZIP');
    const method = buffer.readUInt16LE(offset + 10);
    const compressed = buffer.readUInt32LE(offset + 20);
    const size = buffer.readUInt32LE(offset + 24);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const local = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLength);
    list.set(name, { method, compressed, size, local });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return list;
}

function read(buffer, list, name) {
  const entry = list.get(name);
  if (!entry) return null;
  if (entry.size > MAX_ENTRY) throw new Error('ZIP_TOO_LARGE');
  const { local } = entry;
  if (buffer.readUInt32LE(local) !== 0x04034b50) throw new Error('BAD_ZIP');
  const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
  const data = buffer.subarray(start, start + entry.compressed);
  if (entry.method === 0) return data;
  if (entry.method === 8) return zlib.inflateRawSync(data, { maxOutputLength: MAX_ENTRY });
  throw new Error('ZIP_METHOD');
}

function open(buffer) {
  const list = entries(buffer);
  return {
    names: () => [...list.keys()],
    text: name => { const data = read(buffer, list, name); return data ? data.toString('utf8') : null; },
  };
}

module.exports = { open };
