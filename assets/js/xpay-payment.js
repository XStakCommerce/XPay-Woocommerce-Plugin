document.addEventListener("DOMContentLoaded", function () {
  window.WC_XPAY = new XPay({
    publishableKey: wc_xpay.publishableKey,
    accountId: wc_xpay.accountId,
  });

  if (window.location.pathname.includes("/checkout")) {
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
        ":focus": {},
        ":hover": {},
        "::placeholder": {},
        "::selection": {},
      },
    };

    let checkInterval = null;
    let lastWidgetState = null; // Track if widget had children
    let cartTotal = null; // Sent by the server with each checkout refresh (xpay_cart_total).
    const applePay = window.wcXpayApplePay;
    // This script also loads on the block checkout, where block-xpay-payment.js runs Apple Pay.
    const isClassicCheckout = jQuery("form.checkout").length > 0;

    function mountWidget() {
      WC_XPAY.element(
        "#wc_xpay_widget",
        Object.assign({}, options, isClassicCheckout ? { apple_pay_config: applePay.config(cartTotal) } : {})
      );
    }

    function startChecking() {
      // Don't start if already running
      if (checkInterval) return;

      checkInterval = setInterval(function () {
        const widget = document.querySelector("#wc_xpay_widget");

        if (!widget) return;

        const hasChildren = widget.hasChildNodes();

        // Initialize if widget is empty
        if (!hasChildren) {
          console.log("Initializing XPay widget...");
          mountWidget();
        }

        // If widget now has children and is initialized, stop checking for a bit
        if (hasChildren && lastWidgetState === false) {
          console.log("XPay widget initialized, pausing checks...");
          stopChecking();
          // Resume checking after a delay (in case user switches payment methods)
          setTimeout(startChecking, 2000);
        }

        lastWidgetState = hasChildren;
      }, 500);
    }

    function stopChecking() {
      if (checkInterval) {
        clearInterval(checkInterval);
        checkInterval = null;
      }
    }

    // Start initial checking
    startChecking();

    // Listen for WooCommerce checkout updates (when payment method might change)
    jQuery(document.body).on("updated_checkout", function (e, data) {
      console.log("Checkout updated, resuming widget checks...");
      lastWidgetState = null;
      startChecking();

      // The Apple Pay amount is fixed when the element mounts: mount again when the total changes.
      // Only where Apple Pay can run, since mounting again clears typed card details.
      const total = data && data.fragments ? data.fragments.xpay_cart_total : undefined;
      if (total === undefined || total === cartTotal) return;
      cartTotal = total;
      const widget = document.querySelector("#wc_xpay_widget");
      if (isClassicCheckout && window.ApplePaySession && applePay.state === "idle" && widget && widget.hasChildNodes()) {
        mountWidget();
      }
    });

    // The shopper authorized in the Apple Pay sheet: place the order, which creates the intent.
    WC_XPAY.on("apple-pay-ready", function () {
      if (!isClassicCheckout) return;
      applePay.state = "submitting";
      const form = jQuery("form.checkout").trigger("submit");
      // WooCommerce adds "processing" when it sends the order; without it nothing was sent and no
      // checkout_error will come, so close the sheet now (a stale state would also misroute a later card payment).
      if (!form.hasClass("processing")) applePay.abort();
    });

    // Placing the order failed (validation, intent): close the sheet. WooCommerce also fires this on
    // success (redirect is false), but by then the state is already "confirming".
    jQuery(document.body).on("checkout_error", function () {
      if (isClassicCheckout && applePay.state === "submitting") applePay.abort();
    });

    // Cleanup on page unload
    window.addEventListener("beforeunload", function () {
      stopChecking();
    });

    // Add event listener if the form exists
    // WooCommerce fires this with jQuery's triggerHandler, which only reaches handlers bound with jQuery.
    var checkout_form = jQuery("form.checkout");
    if (checkout_form.length) {
      checkout_form.on(
        "checkout_place_order_success",
        function (e, args, checkout) {
          if (checkout.selectedPaymentMethod != "payment_method_xpay") {
            return;
          }
          if (typeof args.xpay_data == "undefined") {
            return false;
          }
          args.xpay_data = JSON.parse(args.xpay_data);
          // redirect is false, so WooCommerce unblocks the form right after this handler (checkout_error).
          // Keep it blocked until the payment settles: a second click would confirm the same intent again.
          const $form = checkout.$checkout_form;
          jQuery(document.body).one("checkout_error", function () {
            $form.addClass("processing").block({ message: null, overlayCSS: { background: "#fff", opacity: 0.6 } });
          });
          const unblock = function () {
            $form.removeClass("processing").unblock();
          };
          try {
            let customer = args.xpay_data.customer;
            const response = (
              applePay.state === "submitting"
                ? applePay.confirm(args.xpay_data)
                : WC_XPAY.confirmPayment({
                    paymentMethodType: "card",
                    clientSecret: args.xpay_data.clientSecret,
                    customer: customer,
                    encryptionKey: args.xpay_data.encryptionKey,
                  })
            )
              .then((res) => {
                console.log(res);
                // Payment confirmed, redirect to thankyou page.
                if (res.error == false) {
                  if (
                    -1 === args.xpay_data.redirect.indexOf("https://") ||
                    -1 === args.xpay_data.redirect.indexOf("http://")
                  ) {
                    window.location = args.xpay_data.redirect;
                  } else {
                    window.location = decodeURI(args.xpay_data.redirect);
                  }
                } else {
                  unblock();
                }
              })
              .catch((err) => {
                unblock();
                if (typeof err === "object") {
                  // Payment not successful.
                  document.dispatchEvent(
                    new CustomEvent("xpayPaymentError", { detail: [err, args] })
                  );
                  showMessage(err.message);
                } else {
                  showMessage(err);
                }
              });
          } catch (e) {
            console.log(e);
          }
          console.log(true);
          return true;
        }
      );
    } else {
      console.log("Checkout form not found.");
    }
  }
});

/**
 * Show error message on Xpay Widget.
 * @param {string} messageText
 */
async function showMessage(messageText) {
  const messageContainer = document.querySelector("#wc_xpay_payment-message");

  if (messageContainer) {
    messageContainer.classList.remove("hidden");
    messageContainer.textContent = messageText;
    messageContainer.innerHTML +=
      '. <a class="xpay-try-again" style="cursor:pointer;color: red;" onClick="window.location.reload()">Retry</a>';
  } else {
    console.log("#wc_xpay_payment-message not found.");
  }
}
