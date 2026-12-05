# Clearname

Clearname is an invoice app for QDay Aevum testnet. A merchant issues a tUSD8 invoice with a payee name and address. The payer has to type that name and the last four hex characters of the payee address before the contract will move any tokens.

The check is the same idea as Confirmation of Payee in bank payments: look at the name, type it back, and only then send the money. The match is exact, including spaces and letter case, and it is enforced on chain, not just in the browser.

This project was built for Aevum Builder Challenge #1. All settlement is meant to run on Aevum testnet (chain 44005) using the official tUSD8 token. Test tokens have no cash value.

Author: ArkNet Digital. License: MIT.

## The problem

Stablecoin invoices are easy to get wrong. A typo in an address, or a lookalike character, can send the payment to the wrong account. A web form that only shows a confirm button does not force the payer to notice the name. Clearname makes that notice part of the transaction itself.

## How a payment works

1. The merchant connects a wallet on QDay Aevum (chain 44005) and creates an invoice: payee address, payee name, amount in tUSD8, expiry, an optional allowed payer, and a short memo.
2. The contract stores the invoice and emits `InvoiceCreated` with a numeric id.
3. The merchant shares a pay link with that id (`?pay=<id>`).
4. The payer opens the invoice, reads the name and address, and types the name plus the last four hex characters of the address.
5. The app asks the payer to approve tUSD8, then calls `pay`. If either check fails, the contract reverts and no tokens move. If both pass, tUSD8 goes from the payer to the payee and the invoice is marked paid.
6. The merchant can cancel an unpaid invoice. A paid invoice cannot be cancelled or paid again.

## Architecture

- `contracts/src/ClearnameInvoice.sol` is the invoice contract. It compiles for the Shanghai EVM, which is what Aevum uses.
- Payments use the official tUSD8 ERC-20 at `0x456569838f1d43009A91ebA4263147Afd7233483` (6 decimals), as listed on [QDay official links](https://qday.io/official-links) (verified 10 November 2026). The token was also read back from the Aevum explorer on 4 December 2026: symbol tUSD8, 6 decimals.
- `web/` is a static page that talks to the contract through a browser wallet. It can add or switch to Aevum using the official RPC and explorer.
- Unit tests in `contracts/test` use a local mock token with the same 6 decimals. They do not touch mainnet or spend any real funds.

See `docs/architecture.md` for a slightly longer walkthrough of the contract and the interface.

## Network values (from official QDay docs)

| Field | Value |
|---|---|
| Network | QDay Aevum testnet |
| Chain ID | 44005 (hex 0xABE5) |
| RPC | https://rpc-test.qday.info |
| WebSocket | wss://rpc-test.qday.info |
| Explorer | https://explorer-test.qday.info |
| Native gas token | tQDAY, 18 decimals |
| Faucet | https://faucet.qday.info/en |
| Official tUSD8 | 0x456569838f1d43009A91ebA4263147Afd7233483 |

Sources: [Official Links](https://qday.io/official-links), [Aevum Testnet: How do I get started?](https://qday.io/news/aevum-testnet-getting-started), and [the builder challenge brief](https://qday.io/builder-challenge).

Do not use chain IDs 44001 or 44003. Those belong to the older QDay networks. Contracts and balances do not carry over.

## Run the tests

You need [Foundry](https://book.getfoundry.sh/getting-started/installation). `forge-std` is a git submodule, so clone with submodules.

```bash
git clone --recurse-submodules https://github.com/jayblast-spec/clearname.git
cd clearname/contracts
forge test -vv
```

The tests cover a happy-path payment, a wrong name, a wrong address tail, expiry, cancel, a second payment, a restricted payer, and basic input checks.

## Deploy to Aevum testnet

Use a throwaway key that has never held real funds. Claim test tQDAY and tUSD8 from [the faucet](https://faucet.qday.info/en). The official getting-started guide says a brand-new wallet should use that faucet first, because it covers gas for the first claim.

```bash
export PRIVATE_KEY=0x...          # testnet key only
export AEVUM_RPC=https://rpc-test.qday.info
cd contracts
forge script script/Deploy.s.sol:Deploy --rpc-url $AEVUM_RPC --private-key $PRIVATE_KEY --broadcast
```

Confirm `chainid` in the script output is `44005`. Then verify:

```bash
forge verify-contract \
  --chain-id 44005 \
  --verifier blockscout \
  --verifier-url https://explorer-test.qday.info/api \
  <CONTRACT_ADDRESS> \
  src/ClearnameInvoice.sol:ClearnameInvoice
```

Copy the address into `web/config.js`:

```js
window.CLEARNAME = { invoiceAddress: "0x..." };
```

Serve the web folder and open it in a browser with a wallet:

```bash
python3 -m http.server 8080 --directory web
```

Or run the Docker image in `Dockerfile`, which serves the same files on port 8080.

To demo a payment you need two test wallets (or one wallet used as both merchant and payer). Each wallet needs tQDAY for gas. The payer also needs tUSD8.

## Live demo

The web app is hosted at https://clearname-aevum.vercel.app. It is a static page that talks to the contract through a browser wallet on Aevum testnet. You can also run it from the Docker image:

```bash
docker build -t clearname . && docker run --rm -p 8080:8080 clearname
```

## What this is not

Clearname is a hackathon prototype. It has not been used in production, it has no mainnet volume, and it has not been audited. Only test tokens are involved.

x402, the official stablecoin paymaster, and agent wallets have official pages that describe them as live on Aevum, but the same getting-started article says their contract addresses and step-by-step docs were still to be published. Clearname therefore uses a normal ERC-20 `transferFrom` paid in tQDAY gas, which is documented and works with a regular wallet such as MetaMask.

## Third-party notices

The official tUSD8 address, chain parameters, faucet, and explorer come from QDay / PQA Labs documentation. The browser page loads `ethers` v6 from jsDelivr at runtime. Solidity 0.8.24 and Foundry are used to compile and test. This repository does not copy the official Aevum starter kit's checkout contract.
