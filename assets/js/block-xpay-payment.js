jQuery('document').ready(function($ ){

    // WC Blocks also loads this on the cart page, where the SDK isn't loaded.
    if (typeof XPay === 'undefined') return;

    const WC_XPAY = new XPay({ publishableKey: wc_xpay.publishableKey, accountId: wc_xpay.accountId });

    window.WC_XPAY = WC_XPAY; // to be utilized in payment block.
    const applePay = window.wcXpayApplePay;

    /**
     * Cart total in major units, e.g. "1500.00" (the Store API sends minor units).
     */
    function cartTotal() {
        const totals = wp.data.select('wc/store/cart').getCartTotals();
        const minorUnit = totals.currency_minor_unit;
        return (Number(totals.total_price) / Math.pow(10, minorUnit)).toFixed(minorUnit);
    }
   /*
   * Initializing Payment widget on checkout page.
   */
    function waitForXpayWidget() {
    if ($('#wc_xpay_widget').length) {
        initializeXpayPaymentWidget();
    }
}
    setTimeout(waitForXpayWidget, 500);
    $(document.body).on('change', 'input[name="radio-control-wc-payment-method-options"]', function () {
        if ($(this).val() === 'xpay') {
            setTimeout(waitForXpayWidget, 300);
        }
    });
    const observer = new MutationObserver(function () {
        if ($('#wc_xpay_widget').length && $('#wc_xpay_widget').is(':empty')) {
            initializeXpayPaymentWidget();
        }
    });
    observer.observe(document.body, {
        childList: true,
        subtree: true
    });

    function initializeXpayPaymentWidget(force){
      const options = {
        override: true,
        fields: {
            creditCard: {
              placeholder: "1234 1234 1234 1234",
              label: "Enter your credit card",
            },
            exp: {
              placeholder: "Exp. Date",
            },
        },
        style: {
            ".input": {},
            ".invalid": {},
            ".label": {},
            ".input:focus": {
              "border-color": "blue",
              "box-shadow": "none",
            },
            ":hover": {},
            "::placeholder": {},
            "::selection": {},
        },
    };

    if ( $('#wc_xpay_widget').length == 0) {
        return;
    } 
    else if( force || $('#wc_xpay_widget').is(':empty') ) {
        const app = WC_XPAY.element("#wc_xpay_widget", Object.assign({}, options, { apple_pay_config: applePay.config(cartTotal()) }));
    } else {
        console.log('XPay already initialized.');
    }
  }

  // The Apple Pay amount is fixed when the element mounts: mount again when the cart total changes.
  // Only where Apple Pay can run, since mounting again clears typed card details.
  wp.data.subscribe(function () {
      if (!window.ApplePaySession || applePay.state !== 'idle' || applePay.amount === cartTotal()) return;
      if ($('#wc_xpay_widget').length && !$('#wc_xpay_widget').is(':empty')) {
          initializeXpayPaymentWidget(true);
      }
  });

  // The shopper authorized in the Apple Pay sheet: place the order, which creates the intent.
  WC_XPAY.on('apple-pay-ready', function () {
      const button = document.querySelector('.wc-block-components-checkout-place-order-button');
      if (!button || button.disabled) {
          applePay.abort();
          wp.data.dispatch('core/notices').createErrorNotice('Your order could not be placed just now. Please try Apple Pay again.', { context: 'wc/checkout' });
          return;
      }
      applePay.state = 'submitting';

      // Placing the order failed (field validation or the server): the checkout goes back to idle. Close the sheet.
      const checkout = wp.data.select('wc/store/checkout');
      let started = false;
      const unsubscribe = wp.data.subscribe(function () {
          if (applePay.state !== 'submitting') {
              unsubscribe();
          } else if (!checkout.isIdle()) {
              started = true;
          } else if (started) {
              unsubscribe();
              applePay.abort();
          }
      });
      button.click();
      // The click never started the checkout: close the sheet (a stale state would also misroute a later card payment).
      setTimeout(function () {
          if (applePay.state === 'submitting' && !started) {
              unsubscribe();
              applePay.abort();
          }
      }, 1000);
  });

  /*
   * Handle Confirm Payment errors.
   */
  wp.hooks.addAction( `xpayBlockPaymentError`, 'xpay-checkout-block', function( error, args) {
      let xpay_data = JSON.parse(args.processingResponse.paymentDetails.xpay_data);

      // An earlier confirm already submitted the card for this intent. Go to the order page;
      // the order is marked paid only by XPay's signed webhook, never by this redirect.
      if( error.message === "Payment Method is already attached"){
          if ( -1 === xpay_data.redirect.indexOf( 'https://' ) || -1 === xpay_data.redirect.indexOf( 'http://' ) ) {
              window.location = xpay_data.redirect;
          } else {
              window.location = decodeURI( xpay_data.redirect );
          }
      }else{
        $('button.wc-block-components-checkout-place-order-button').prop('disabled', false);
        $('button.wc-block-components-checkout-place-order-button .wc-block-components-button__text').text('Place Order');
      }
  }); 
});

async function showMessage(messageText) {
    const messageContainer = document.querySelector("#wc_xpay_payment-message");
    messageContainer.classList.remove("hidden");
    messageContainer.textContent = messageText;
    messageContainer.innerHTML  += '. <a class="xpay-try-again" style="cursor:pointer;color: red;" onClick="window.location.reload()">Retry</a>';
}