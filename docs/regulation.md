# Regulation: open questions

This is not legal advice. It lists what a pilot in Indonesia would have to clear, as questions for an Indonesian payments lawyer. Nothing here has been checked by one.

## Money and the token

1. **Rupiah-only payments.** Indonesia's Currency Law (Law 7/2011) requires rupiah for payment transactions in Indonesia. A pilot would need a rupiah instrument, not a crypto token. Could the "rupiah token" be a bank's own e-money or deposit liability, recorded on Fiber channels, so that legally the motorist pays in rupiah?
2. **E-money and payment licensing.** Bank Indonesia regulates e-money and payment service providers. Which licence would the operator (the hub) need, and can a licensed bank run the hub under its existing licence?
3. **Stored value in a prepaid channel.** The motorist's prepaid channel balance looks like stored value. Does it count as e-money, a deposit, or a prepaid parking right sold by the city?
4. **Crypto-asset rules.** If any on-chain token is involved, how do OJK's crypto-asset rules apply, and can a pilot run in a regulatory sandbox?

## Regional finance

5. **Treasury account.** Parking fees are regional revenue (retribusi). Regional regulations expect revenue to go into the regional general treasury account (RKUD). Can the attendant's share be paid directly, inside the motorist's payment, without first passing through the RKUD? If not, can the city's share go to the RKUD while the attendant's share is treated as the attendant's own income from the start?
6. **Mayoral regulation as the fee.** If the split is set by mayoral regulation (as Surabaya's 50/40/10), can the regulation reference a payment rule enforced by software, and what audit trail does the regional audit board (BPK) need? KARCIS exports a CSV per payment.

## Data and consumers

7. **Personal data.** Receipts are public but hold no personal data (point, time, amounts, hashes). Does linking a prepaid channel to a vehicle registration (the subscription the city announced on 16 Dec 2026, E9) bring it under the Personal Data Protection Law (Law 27/2022)?
8. **Consumer protection.** What must the motorist be told before paying (the split, the operator, refunds), and how is an unspent prepaid balance returned?

## What KARCIS does today

- tIDR is a self-issued test token on CKB testnet, labelled "mocked" everywhere. No real money moves.
- Top-up and bank cash-out are simulated and labelled.
