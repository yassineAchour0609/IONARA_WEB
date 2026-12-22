const db = require('../config/db');
const { ApiError } = require('../lib/errors');

// Payment receipts attached to orders (one per order: a new file replaces the previous one).
const MAX_BYTES = 4 * 1024 * 1024;
// The type comes from the first bytes of the file, never from what the browser says.
function detectType(data) {
  if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (data.toString('latin1', 0, 5) === '%PDF-') return 'application/pdf';
  return null;
}

function parse(body) {
  const match = typeof body?.dataUrl === 'string' && /^data:[a-z0-9.+/-]*;base64,([A-Za-z0-9+/]+={0,2})$/i.exec(body.dataUrl);
  if (!match) throw new ApiError(400, 'INVALID_RECEIPT');
  const data = Buffer.from(match[1], 'base64');
  if (data.length > MAX_BYTES) throw new ApiError(413, 'INVALID_RECEIPT');
  const mime = detectType(data);
  if (!mime) throw new ApiError(400, 'INVALID_RECEIPT');
  const name = typeof body.name === 'string' ? body.name.replace(/[\u0000-\u001f\u007f/\\]/g, ' ').trim().slice(0, 120) : '';
  return { mime, data, name };
}

// Saves the receipt only while the order still waits for its payment, in one statement so that an order
// confirmed at the same moment keeps the receipt the admin looked at. Returns false when it is too late.
async function save(orderId, { mime, data, name }) {
  const { rowCount } = await db.query(
    `INSERT INTO order_receipts (order_id, mime, name, data)
     SELECT id, $2, $3, $4 FROM orders WHERE id = $1 AND payment_status = 'unpaid' AND status <> 'cancelled'
     ON CONFLICT (order_id) DO UPDATE SET mime = EXCLUDED.mime, name = EXCLUDED.name, data = EXCLUDED.data, created_at = NOW()`,
    [orderId, mime, name, data],
  );
  return rowCount > 0;
}

async function find(orderId) {
  const { rows } = await db.query('SELECT mime, name, data FROM order_receipts WHERE order_id = $1', [orderId]);
  return rows[0] ? { mime: rows[0].mime, name: rows[0].name, data: Buffer.from(rows[0].data) } : null;
}

// Descriptions (without the files) by order id.
async function forOrders(ids) {
  const { rows } = await db.query('SELECT order_id, mime, name, created_at FROM order_receipts WHERE order_id = ANY($1::uuid[])', [ids]);
  return Object.fromEntries(rows.map(r => [r.order_id, { mime: r.mime, name: r.name, uploadedAt: r.created_at }]));
}

module.exports = { parse, save, find, forOrders, MAX_BYTES };
