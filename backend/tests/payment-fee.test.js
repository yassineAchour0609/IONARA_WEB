const { test } = require('node:test');
const assert = require('node:assert/strict');
const { withPaymentFee } = require('../lib/paymentFee');

test('Ooredoo: ×1.4 up to 100 DT, ×1.3 above, rounded up to a whole dinar', () => {
  for (const [total, expected] of [[0, 0], [10, 14], [19.5, 28], [27.3, 39], [30, 42], [45, 63], [99.999, 140], [100, 140], [100.001, 131], [101, 132], [110, 143], [250, 325]]) {
    const priced = withPaymentFee({ subtotal: total, discount: 0, total }, 'solde ooredoo');
    assert.equal(priced.total, expected, `${total} DT`);
    assert.equal(Math.round((total + priced.paymentFee) * 1000), expected * 1000);
  }
});

test('other payment methods keep the total, millimes included', () => {
  for (const method of ['d17', 'flouci', 'online', 'manual']) assert.deepEqual(withPaymentFee({ total: 33.331 }, method), { total: 33.331, paymentFee: 0 });
});
