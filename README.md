# WooCommerce XPay Gateway

Take card, JazzCash, Easypaisa, Apple Pay and Google Pay payments in WooCommerce through XPay.

| | |
|---|---|
| Plugin version | 3.0.0 |
| Asset version (`WCXPAY_VERSION`) | 2.3.0 |
| XPay SDK | v5: `https://js.xstak.com/v5/xpay.js` (live), `https://js.xstak.com/v5/xpay-stage.js` (test) |
| Tested with | WooCommerce 6.0 – 11.2.1, PHP 7.4 – 8.3 |
| Checkout | Classic, Blocks and order-pay |
| Order storage | Legacy posts and HPOS |

## Install

1. Copy the plugin folder to `wp-content/plugins/` and activate **WooCommerce XPay Gateway**. WooCommerce must be active.
2. Go to **WooCommerce → Settings → Payments → XPay**.

## Settings

| Setting | Notes |
|---|---|
| Mode | `TEST` (staging API and SDK) or `LIVE` |
| Account ID | From the XPay dashboard |
| Publishable Key, Secret Key, API HMAC Secret, Webhook HMAC Secret | Live credentials |
| Test Publishable Key, Test Secret Key, Test API HMAC Secret, Test Webhook HMAC Secret | Test credentials |
| Webhook URL | Read-only. Copy it to the XPay dashboard |
| Enable debug log | Logs to WooCommerce → Status → Logs, source `xpay-gateway-debug` |
| Error notification Recipient(s) | Comma-separated emails for API errors |

## Payment flow

1. The shopper places the order. The plugin creates the XPay payment intent (`POST v1/payment/intent`, signed with the API HMAC secret).
2. The browser confirms the payment with the XPay SDK.
3. XPay calls the webhook. The plugin checks `X-Signature` (HMAC-SHA256 of the raw body with the Webhook HMAC secret) and marks the order paid. Only the webhook marks an order paid.

Webhook routes: `POST /wp-json/xpay/v1/update_payment` and `POST /wp-json/xpay/v1/update_payment/bank`.

## Apple Pay

- Shown in Safari on devices that support Apple Pay, when Apple Pay is enabled for the store in XPay.
- The payment intent is created only after the shopper approves in the Apple Pay sheet, then the payment is confirmed. If the order cannot be placed or the cart total changed, the sheet closes and nothing is charged.
- PKR: the sheet shows the total rounded up to the whole rupee. The payment intent keeps the exact order total.

## Development

The Blocks payment method is built from `resources/js/` into `assets/js/frontend/`. Commit the build output.

```sh
npm ci
npm run build        # Node 17+: NODE_OPTIONS=--openssl-legacy-provider npm run build
```

Other scripts (`assets/js/*.js`) are plain JavaScript and need no build.

## Tests

```sh
node tests/apple-pay-check.js                                    # Apple Pay helper
docker run --rm -v "$PWD:/p:ro" php:8.2-cli \
  php -d zend.assertions=1 -d assert.exception=1 /p/tests/webhook-test.php   # webhook, no WordPress
wp eval-file tests/wc-integration-test.php                       # real WP + WooCommerce test site only
```

## Changelog

### 3.0.0
- Apple Pay on classic and Blocks checkout (XPAY-4249).
- Classic checkout: card payment confirmation runs again and the form stays blocked until it finishes.
- Blocks: script asset version and dependencies load correctly.
