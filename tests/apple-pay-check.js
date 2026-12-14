// Checks the shared Apple Pay logic (assets/js/xpay-apple-pay.js) with a mocked XPay SDK. Run: node tests/apple-pay-check.js
const assert = require('assert');
const destroyed = [];
let confirmImpl;
global.window = { WC_XPAY: { destroy: (s) => destroyed.push(s), confirmPayment: (a) => confirmImpl(a) } };
global.wc_xpay = { applePay: { currency: 'PKR', country: 'PK', storeName: 'Shop' } };
require(require('path').join(__dirname, '../assets/js/xpay-apple-pay.js'));
const ap = window.wcXpayApplePay;

// Blocks conversion (same expression as block-xpay-payment.js cartTotal()).
const toMajor = (price, minor) => (Number(price) / Math.pow(10, minor)).toFixed(minor);
assert.strictEqual(toMajor('150000', 2), '1500.00');
assert.strictEqual(toMajor('12345', 2), '123.45');
assert.strictEqual(toMajor('1500', 0), '1500');

assert.strictEqual(ap.config(0), undefined);
assert.strictEqual(ap.config(null), undefined);
// PKR: sheet amount rounded up to a whole number; the exact total is kept for the intent check.
assert.deepStrictEqual(ap.config('123.45'), { amount: '124', currency: 'PKR', country: 'PK', storeName: 'Shop' });
assert.strictEqual(ap.amount, '123.45');
assert.strictEqual(ap.config('1500.00').amount, '1500');
assert.strictEqual(ap.config(1500).amount, '1500');
// Other currencies keep their decimals.
wc_xpay.applePay.currency = 'USD';
assert.strictEqual(ap.config('123.45').amount, '123.45');
wc_xpay.applePay.currency = 'PKR';

(async () => {
  // Mismatched amount: sheet closed, no confirm, rejected.
  confirmImpl = () => assert.fail('must not confirm');
  await assert.rejects(ap.confirm({ amount: 200, currency: 'PKR', clientSecret: 's' }), /total changed/);
  assert.deepStrictEqual(destroyed, ['#wc_xpay_widget']); assert.strictEqual(ap.state, 'idle');
  ap.config('123.45');
  await assert.rejects(ap.confirm({ amount: '123.45', currency: 'USD', clientSecret: 's' }), /total changed/);

  // Same amount (number vs string): confirms with apple-pay + client secret.
  ap.config('123.45');
  confirmImpl = (a) => { assert.deepStrictEqual(a, { paymentMethodType: 'apple-pay', clientSecret: 's' }); assert.strictEqual(ap.state, 'confirming'); return Promise.resolve({ status: 'succeeded', error: false }); };
  assert.deepStrictEqual(await ap.confirm({ amount: 123.45, currency: 'pkr', clientSecret: 's' }), { status: 'succeeded', error: false });
  assert.strictEqual(ap.state, 'idle');

  // Uncertain result: go to the order page.
  confirmImpl = () => Promise.reject({ status: 'timeout', uncertain: true, message: 'x' });
  assert.deepStrictEqual(await ap.confirm({ amount: '123.45', clientSecret: 's' }), { error: false });
  // Plain failure: rejected with the message.
  confirmImpl = () => Promise.reject({ status: 'cancelled', uncertain: false, message: 'Payment cancelled.' });
  await assert.rejects(ap.confirm({ amount: '123.45', clientSecret: 's' }), (e) => e.message === 'Payment cancelled.');
  assert.strictEqual(ap.state, 'idle');
  console.log('all checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
