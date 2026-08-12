# Part 2

Review of the "Account Information" payment screen for a global SaaS company. Since it's a global SaaS company, I assumed the screen needs to work for customers outside the US, and that the charge is likely recurring, not a one-off.

## a) Problems with this screen

**1. No Country field.** The form asks for Street Address, City, "State or Province" and Postal Code, but never asks which country. For a global company that's a real gap country determines address validation, tax treatment, and which payment methods/currencies are even legal to offer.

**2. "State or Province" is required, and the dropdown looks US-only.** Plenty of countries (Israel, Singapore, UAE, Denmark) don't have states or provinces. A required field the customer can't truthfully answer means they either abandon or enter garbage to get past it.

**3. "Postal Code (no dashes)" is required and rejects valid formats.** Some countries have no postal code at all (UAE, Hong Kong). Others use dashes as part of the correct format as Japan `100-0001`, US ZIP+4 `12345-6789` - so telling users to strip them produces a stored value that's wrong.

**4. No CVV field.** The form collects card number and expiry but no security code. For a card-not-present transaction that's a meaningful fraud gap, most processors use CVV as a primary fraud signal. It's possible it lives on a later step, worth confirming.


**5. Double-submit isn't prevented.** "Continue" has no disabled/loading state. On a slow connection, users naturally click again, if the request isn't idempotent server-side, that's a duplicate charge, one of the worst bug classes in billing.


**6. "Payment Amount 30.00" has no currency, no description, and no billing period.** Thirty of what? Is it monthly? Recurring? A customer can't meaningfully consent to a charge with this little context, and recurring billing without a stated mandate is a compliance problem under PSD2 too.

**7. Cardholder name is split into First / MI / Last.** The name on a card is one line. "MI" is a US-specific convention that breaks for mononyms and names with two surnames (common in Spanish/Portuguese naming). Should be a single "Name on card" field.


## b) Sample test cases

**01 - Address for a country with no state or postal code**
Fill in a valid card and a billing address in a country with no state/postal code concept e.g. Dubai, UAE. Try to select the country, leave State and Postal Code blank, submit. *Expected:* a Country field exists, the address fields adapt (state/postal code become optional or hidden for that country), and the form submits. *Actual on this mock-up:* blocked - no Country field exists, and State/Postal Code are both required with US-only formats.

**02 - Double submission must not double-charge**
Fill the form completely, throttle the network, click Continue, then click it twice more while the first request is still in flight. Check the payment provider's transaction log. *Expected:* the button disables after the first click, only one authorization appears in the log, and the request carries an idempotency key so even a retried request can't create a second charge.

**03 - Card number and expiry validation**
Try a few inputs: a valid card number with spaces (should be accepted, spaces stripped), a number that fails the Luhn check (should be rejected inline with a message), a valid Mastercard number while "VISA" is selected (brand should auto-detect and correct itself, not blame the user), and an expiry date already in the past (should be rejected before submission, not deferred to the gateway).

## c) Product solution for the most severe bug

**Most severe: the address block is US-only (findings 1–3).** I'd rank it above the security findings because those are inferences from a static image, while this one is plainly visible and because of blast radius. A missing CVV raises decline rates, a US-only address form *blocks* every customer whose address doesn't fit the US shape, at the moment they're trying to pay. It's also the easiest failure to miss, since those users just leave.

**Fix:** make Country the first field, defaulted from locale but editable, and have the address fields adapt to it - correct label, requiredness and postal format per country, driven by a country-address dataset rather than hand-written conditionals. I'd adopt the payment provider's address component (Stripe's Address Element or similar) instead of building it, which also tends to fix the PCI-scope issue since those ship as hosted fields.
Knowing the country then gives you the currency next to the amount and the VAT field for free. Ship it to non-US traffic first and watch completion rate by country.