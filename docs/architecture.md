# Clearname architecture

## On-chain

`ClearnameInvoice` holds invoices in a mapping, with ids starting at 1. Each invoice records the merchant who created it, the payee, the exact payee name, the amount in tUSD8 base units, timestamps, an optional payer restriction, and later the payer and paid-at time.

`pay` is the only function that moves tokens. It checks, in order:

- the invoice exists
- it is not already paid or cancelled
- it has not expired
- the caller is the restricted payer, if one was set
- `keccak256(confirmedName)` equals `keccak256(payeeName)` (exact bytes, not a fuzzy match)
- `payeeTail` equals the last two bytes of the payee address

Only then does it write `paidBy` and `paidAt`, and finally call `token.transferFrom(payer, payee, amount)`. If the token call returns false, the whole transaction reverts.

The merchant can `cancel` an unpaid invoice. There is no admin, no fee, and no way for the contract to hold or sweep customer funds. Tokens go straight to the payee.

Name length is capped at 80 bytes and memo length at 280 bytes so a caller cannot store an unbounded string. Amounts must be greater than zero and the expiry must be in the future at creation.

Aevum runs the Shanghai EVM. The contract is compiled with `evm_version = "shanghai"` and Solidity 0.8.24, so it does not emit Cancun-only opcodes.

## Off-chain

`web/` is static HTML, CSS, and JavaScript. After the user connects a wallet, the page asks the wallet to switch to or add Aevum with the official chain id 44005 and RPC `https://rpc-test.qday.info`. Creating an invoice sends `createInvoice`. Paying first approves tUSD8 for the invoice contract, then calls `pay` with the typed name and a `bytes2` tail.

The payee name is shown on the invoice so the payer can read it, which is how Confirmation of Payee works in practice. The contract still requires the payer to supply the same string. A copied-and-pasted name will pass; a typo or a different letter case will not.

## Demo shape

A complete demo is one merchant creating an invoice and one payer settling it on Aevum, then opening the explorer receipt. A packaged Docker image or `python3 -m http.server` is enough to host the interface. Judges can also call `getInvoice` on the verified contract.
