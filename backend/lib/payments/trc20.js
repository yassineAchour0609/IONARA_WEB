// USDT payments on the TRON network (TRC20), verified on-chain through the public TronGrid API.
// Docs: https://developers.tron.network/reference/get-trc20-transaction-info-by-account-address
const { http } = require('./index');

const TRONGRID_URL = 'https://api.trongrid.io';
// Official Tether USD (USDT) TRC20 contract.
const USDT_CONTRACT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
const ADDRESS_RE = /^T[1-9A-HJ-NP-Za-km-z]{33}$/;
const TX_HASH_RE = /^[0-9a-f]{64}$/;
const MAX_PAGES = 5;

const isTronAddress = value => typeof value === 'string' && ADDRESS_RE.test(value);
const normalizeTxHash = value => (typeof value === 'string' ? value.trim().toLowerCase().replace(/^0x/, '') : '');
const isTxHash = value => TX_HASH_RE.test(value);
// USDT has 6 decimals; order totals in USD have at most 2.
const toMicroUsdt = amount => BigInt(Math.round(Number(amount) * 100)) * 10000n;

// Looks for a confirmed USDT transfer with this hash sent to `address` at or after `sinceMs`.
// Returns { found: false } or { found: true, value: BigInt (micro-USDT) }.
async function findUsdtTransfer({ address, txHash, sinceMs, apiKey }) {
  const headers = apiKey ? { 'TRON-PRO-API-KEY': apiKey } : {};
  let fingerprint = '';
  for (let page = 0; page < MAX_PAGES; page++) {
    const params = new URLSearchParams({
      only_confirmed: 'true', only_to: 'true', limit: '200', contract_address: USDT_CONTRACT, min_timestamp: String(Math.max(0, sinceMs)),
    });
    if (fingerprint) params.set('fingerprint', fingerprint);
    const data = await http(`${TRONGRID_URL}/v1/accounts/${address}/transactions/trc20?${params}`, { headers });
    if (!data || data.success === false || !Array.isArray(data.data)) throw new Error('TronGrid returned no data');
    const tx = data.data.find(t => String(t.transaction_id || '').toLowerCase() === txHash);
    if (tx) {
      const valid = tx.to === address && tx.token_info?.address === USDT_CONTRACT && Number(tx.block_timestamp) >= sinceMs && /^\d+$/.test(String(tx.value));
      return valid ? { found: true, value: BigInt(tx.value) } : { found: false };
    }
    fingerprint = data.meta?.fingerprint || '';
    if (!fingerprint) break;
  }
  return { found: false };
}

// Confirmed USDT transfers received by `address` since `sinceMs`, oldest pages first (up to 1000).
async function listUsdtTransfers({ address, sinceMs, apiKey }) {
  const headers = apiKey ? { 'TRON-PRO-API-KEY': apiKey } : {};
  const transfers = [];
  let fingerprint = '';
  for (let page = 0; page < MAX_PAGES; page++) {
    const params = new URLSearchParams({
      only_confirmed: 'true', only_to: 'true', limit: '200', contract_address: USDT_CONTRACT, min_timestamp: String(Math.max(0, sinceMs)),
    });
    if (fingerprint) params.set('fingerprint', fingerprint);
    const data = await http(`${TRONGRID_URL}/v1/accounts/${address}/transactions/trc20?${params}`, { headers });
    if (!data || data.success === false || !Array.isArray(data.data)) throw new Error('TronGrid returned no data');
    for (const t of data.data) {
      const txHash = String(t.transaction_id || '').toLowerCase();
      if (t.to !== address || t.token_info?.address !== USDT_CONTRACT || !isTxHash(txHash) || !/^\d+$/.test(String(t.value))) continue;
      transfers.push({ txHash, value: BigInt(t.value), timestamp: Number(t.block_timestamp) });
    }
    fingerprint = data.meta?.fingerprint || '';
    if (!fingerprint) break;
  }
  return transfers;
}

module.exports = { listUsdtTransfers, USDT_CONTRACT, isTronAddress, normalizeTxHash, isTxHash, toMicroUsdt, findUsdtTransfer };
