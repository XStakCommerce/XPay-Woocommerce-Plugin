/**
 * Apple Pay on the XPay element, shared by the classic and block checkouts.
 *
 * The element shows the Apple Pay button with the cart total (apple_pay_config); no payment intent exists yet.
 * When the shopper authorizes in the Apple Pay sheet the element fires `apple-pay-ready`. The checkout script then
 * places the WooCommerce order, process_payment() creates the intent, and confirm() pays it with its client secret.
 * The XPay SDK closes the sheet if this does not happen within 40 seconds.
 */
window.wcXpayApplePay = {
	// idle -> submitting (sheet authorized, placing the order) -> confirming (intent created, payment running) -> idle
	state: 'idle',
	// Cart total the Apple Pay button was mounted with; the intent amount must match it.
	amount: null,

	/**
	 * apple_pay_config for element(), or undefined to leave Apple Pay off.
	 * @param {string|number|null} amount cart total in major units, e.g. "1500.00"
	 */
	config: function ( amount ) {
		this.amount = amount;
		if ( ! ( Number( amount ) > 0 ) ) {
			return undefined;
		}
		// PKR has no decimals in Apple Pay: the sheet shows the total rounded up to a whole number.
		// Only the sheet: the payment intent keeps the exact order total.
		const sheetAmount = String( wc_xpay.applePay.currency ).toUpperCase() === 'PKR' ? Math.ceil( Number( amount ) ) : amount;
		return Object.assign( { amount: String( sheetAmount ) }, wc_xpay.applePay );
	},

	/**
	 * Close the Apple Pay sheet. Destroying the element ends its Apple Pay flow; the checkout script mounts it again.
	 */
	abort: function () {
		this.state = 'idle';
		window.WC_XPAY.destroy( '#wc_xpay_widget' );
	},

	/**
	 * Pay the intent created for the order. Same contract as confirmPayment() for cards:
	 * resolves { error: false } to send the shopper to the order page, rejects with { message }.
	 * @param {object} xpayData xpay_data from process_payment()
	 */
	confirm: function ( xpayData ) {
		const self = this;
		self.state = 'confirming';

		// The intent must be for the cart total the Apple Pay button was mounted with.
		const currency = String( xpayData.currency || wc_xpay.applePay.currency ).toUpperCase();
		if ( Number( xpayData.amount ) !== Number( self.amount ) || currency !== String( wc_xpay.applePay.currency ).toUpperCase() ) {
			self.abort();
			return Promise.reject( new Error( 'Your order total changed. Please review your order and pay again.' ) );
		}

		return window.WC_XPAY.confirmPayment( { paymentMethodType: 'apple-pay', clientSecret: xpayData.clientSecret } )
			.catch( function ( err ) {
				// The payment may have gone through: the order page shows its live status, so don't offer a retry.
				if ( err && err.uncertain ) {
					return { error: false };
				}
				throw err;
			} )
			.finally( function () {
				self.state = 'idle';
			} );
	},
};
