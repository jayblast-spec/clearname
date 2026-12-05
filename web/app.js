/* Clearname frontend. Talks only to QDay Aevum testnet, chain 44005. */
const AEVUM = {
  chainId: "0xabe5",
  chainIdDec: 44005,
  name: "QDay Aevum",
  rpc: "https://rpc-test.qday.info",
  explorer: "https://explorer-test.qday.info",
  currency: { name: "QDAY", symbol: "tQDAY", decimals: 18 }
};
const TUSD8 = "0x456569838f1d43009A91ebA4263147Afd7233483";

const INVOICE_ABI = [
  "function createInvoice(address payee, string payeeName, uint128 amount, uint64 expiresAt, address payerRestriction, string memo) returns (uint256)",
  "function cancel(uint256 id)",
  "function pay(uint256 id, string confirmedName, bytes2 payeeTail)",
  "function getInvoice(uint256 id) view returns (tuple(address merchant, address payee, uint128 amount, uint64 createdAt, uint64 expiresAt, address payerRestriction, address paidBy, uint64 paidAt, bool cancelled, string payeeName, string memo))",
  "function addressTail(address account) view returns (bytes2)",
  "function nextId() view returns (uint256)",
  "error ZeroAddress()", "error ZeroAmount()", "error EmptyName()", "error NameTooLong()", "error MemoTooLong()",
  "error BadExpiry()", "error UnknownInvoice()", "error AlreadyPaid()", "error AlreadyCancelled()", "error Expired()",
  "error NotMerchant()", "error WrongPayer()", "error NameMismatch()", "error AddressTailMismatch()", "error TransferFailed()",
  "event InvoiceCreated(uint256 indexed id, address indexed merchant, address indexed payee, uint256 amount, uint64 expiresAt)"
];
const ERC20_ABI = [
  "function decimals() view returns (uint8)",
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function symbol() view returns (string)"
];

const ZERO = "0x0000000000000000000000000000000000000000";
const $ = (id) => document.getElementById(id);
const qs = new URLSearchParams(location.search);
let provider, signer, account, invoice, tusd8, decimals = 6;

function contractAddress() {
  const raw = (window.CLEARNAME && window.CLEARNAME.invoiceAddress) || ZERO;
  return raw.toLowerCase();
}

function isConfigured() {
  const a = contractAddress();
  return a && a !== ZERO;
}

const FRIENDLY = {
  NameMismatch: "Rejected by the contract: the name you typed does not match the payee name on the invoice. It has to match exactly, including spaces and capitals. No tUSD8 moved.",
  AddressTailMismatch: "Rejected by the contract: the last four characters do not match the payee address. No tUSD8 moved.",
  Expired: "This invoice has expired. No tUSD8 moved.",
  AlreadyPaid: "This invoice is already paid.",
  AlreadyCancelled: "This invoice was cancelled.",
  WrongPayer: "This invoice can only be paid from a different address.",
  UnknownInvoice: "There is no invoice with that number."
};

function decode(err) {
  const data = err && (err.data || (err.error && err.error.data) || (err.info && err.info.error && err.info.error.data));
  if (typeof data === "string" && data.startsWith("0x") && invoice) {
    try {
      return invoice.interface.parseError(data);
    } catch (_) { /* not one of ours */ }
  }
  return null;
}

function explain(err) {
  const parsed = decode(err);
  if (parsed && FRIENDLY[parsed.name]) return FRIENDLY[parsed.name];
  if (parsed && parsed.name === "Error") return "Rejected: " + parsed.args[0];
  if (parsed) return "Rejected by the contract: " + parsed.name;
  return err.shortMessage || err.reason || err.message || String(err);
}

function showError(msg) {
  $("okBox").classList.add("hidden");
  const box = $("errorBox");
  if (!msg) {
    box.classList.add("hidden");
    box.textContent = "";
    return;
  }
  box.textContent = msg;
  box.classList.remove("hidden");
}

function showOk(text, href, linkText) {
  const box = $("okBox");
  box.textContent = text + " ";
  if (href) {
    const link = document.createElement("a");
    link.href = href;
    link.target = "_blank";
    link.rel = "noreferrer";
    link.textContent = linkText || href;
    box.appendChild(link);
  }
  box.classList.remove("hidden");
}

function fmtUnits(value) {
  return ethers.formatUnits(value, decimals);
}

function parseUnits(text) {
  return ethers.parseUnits(String(text), decimals);
}

function shortAddr(a) {
  if (!a) return "";
  return a.slice(0, 6) + "…" + a.slice(-4);
}

function tailHex(addr) {
  return addr.slice(-4).toLowerCase();
}

async function addOrSwitch() {
  const eth = window.ethereum;
  if (!eth) throw new Error("No browser wallet found. Install MetaMask or another EVM wallet.");
  try {
    await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: AEVUM.chainId }] });
  } catch (err) {
    if (err && (err.code === 4902 || err.code === -32603)) {
      await eth.request({
        method: "wallet_addEthereumChain",
        params: [{
          chainId: AEVUM.chainId,
          chainName: AEVUM.name,
          nativeCurrency: AEVUM.currency,
          rpcUrls: [AEVUM.rpc],
          blockExplorerUrls: [AEVUM.explorer]
        }]
      });
    } else {
      throw err;
    }
  }
}

async function connect() {
  showError("");
  if (!window.ethereum) throw new Error("No browser wallet found.");
  await addOrSwitch();
  provider = new ethers.BrowserProvider(window.ethereum);
  const net = await provider.getNetwork();
  if (Number(net.chainId) !== AEVUM.chainIdDec) {
    throw new Error("Wallet is not on QDay Aevum (chain 44005). Switch networks and try again.");
  }
  signer = await provider.getSigner();
  account = await signer.getAddress();
  $("netLabel").textContent = shortAddr(account) + " · 44005";
  $("connectBtn").textContent = "Connected";
  if (isConfigured()) {
    invoice = new ethers.Contract(contractAddress(), INVOICE_ABI, signer);
    tusd8 = new ethers.Contract(TUSD8, ERC20_ABI, signer);
    decimals = Number(await tusd8.decimals());
  }
}

function requireReady() {
  if (!signer) throw new Error("Connect a wallet first.");
  if (!isConfigured()) throw new Error("Set the deployed contract address in web/config.js first.");
}

async function createInvoice(ev) {
  ev.preventDefault();
  showError("");
  try {
    requireReady();
    const fd = new FormData(ev.target);
    const payee = String(fd.get("payee") || "").trim();
    const payeeName = String(fd.get("payeeName") || "");
    const amount = parseUnits(fd.get("amount"));
    const days = Number(fd.get("days"));
    const restrictedRaw = String(fd.get("restricted") || "").trim();
    const memo = String(fd.get("memo") || "");
    if (!ethers.isAddress(payee)) throw new Error("Payee address is not valid.");
    let restriction = ZERO;
    if (restrictedRaw) {
      if (!ethers.isAddress(restrictedRaw)) throw new Error("Restricted payer address is not valid.");
      restriction = restrictedRaw;
    }
    const expiresAt = BigInt(Math.floor(Date.now() / 1000) + days * 24 * 60 * 60);
    const tx = await invoice.createInvoice(payee, payeeName, amount, expiresAt, restriction, memo);
    $("createBtn").disabled = true;
    $("createBtn").textContent = "Waiting for confirmation…";
    const rec = await tx.wait();
    let id = null;
    for (const log of rec.logs) {
      try {
        const parsed = invoice.interface.parseLog(log);
        if (parsed && parsed.name === "InvoiceCreated") id = parsed.args.id.toString();
      } catch (_) { /* other logs */ }
    }
    $("createBtn").disabled = false;
    $("createBtn").textContent = "Create invoice";
    const payUrl = new URL(location.href);
    payUrl.searchParams.set("pay", id || "");
    showOk(id ? ("Invoice " + id + " is on chain. Pay link: " + payUrl.toString() + " Transaction:") : "Created. Transaction:", AEVUM.explorer + "/tx/" + rec.hash, "view on the Aevum explorer");
    if (id) {
      $("payIdInput").value = id;
      document.querySelector('[data-tab="pay"]').click();
      await loadPay(id);
    }
  } catch (err) {
    $("createBtn").disabled = false;
    $("createBtn").textContent = "Create invoice";
    showError(explain(err));
  }
}

function statusText(inv) {
  if (inv.cancelled) return "Cancelled";
  if (inv.paidBy && inv.paidBy !== ZERO) return "Paid by " + shortAddr(inv.paidBy);
  const now = Math.floor(Date.now() / 1000);
  if (Number(inv.expiresAt) < now) return "Expired";
  return "Open";
}

async function loadPay(id) {
  requireReady();
  const inv = await invoice.getInvoice(id);
  $("payCard").classList.remove("hidden");
  $("payNum").textContent = "#" + id;
  $("payStatus").textContent = statusText(inv);
  $("payName").textContent = inv.payeeName;
  $("payAddr").textContent = inv.payee;
  $("payAmt").textContent = fmtUnits(inv.amount) + " tUSD8";
  $("payMemo").textContent = inv.memo || "none";
  $("payExp").textContent = new Date(Number(inv.expiresAt) * 1000).toUTCString();
  $("payCard").dataset.amount = inv.amount.toString();
  $("payCard").dataset.payee = inv.payee;
  $("payCard").dataset.open = (statusText(inv) === "Open") ? "1" : "0";
  const bal = await tusd8.balanceOf(account);
  $("balanceLine").textContent = "Your tUSD8 balance: " + fmtUnits(bal);
  $("payBtn").disabled = $("payCard").dataset.open !== "1";
}

async function confirmPay(ev) {
  ev.preventDefault();
  showError("");
  try {
    requireReady();
    const id = $("payIdInput").value;
    if ($("payCard").dataset.open !== "1") throw new Error("This invoice is not open.");
    const name = $("confirmedName").value;
    const tail = $("confirmedTail").value.trim().toLowerCase();
    if (!/^[0-9a-f]{4}$/.test(tail)) throw new Error("Enter exactly four hex characters, for example c8c3.");
    const expected = tailHex($("payCard").dataset.payee);
    if (tail !== expected) throw new Error("Those four characters do not match this payee address. Check the invoice.");
    const amount = BigInt($("payCard").dataset.amount);
    // Simulate first, so a wrong name is rejected before any approval is signed.
    try {
      await invoice.pay.staticCall(id, name, "0x" + tail);
    } catch (simErr) {
      const parsed = decode(simErr);
      if (parsed && FRIENDLY[parsed.name]) throw simErr;
      // Otherwise the checks passed and only the allowance is missing, so go on to approve.
    }
    const allowance = await tusd8.allowance(account, contractAddress());
    $("payBtn").disabled = true;
    if (allowance < amount) {
      $("payBtn").textContent = "Approve tUSD8…";
      const txA = await tusd8.approve(contractAddress(), amount);
      await txA.wait();
    }
    $("payBtn").textContent = "Paying…";
    const tailBytes = "0x" + tail;
    const tx = await invoice.pay(id, name, tailBytes);
    const rec = await tx.wait();
    $("payBtn").textContent = "Paid";
    await loadPay(id);
    const link = AEVUM.explorer + "/tx/" + rec.hash;
    showOk("Paid. The contract checked the name and address tail, then moved tUSD8.", link, "view the receipt on the Aevum explorer");
  } catch (err) {
    $("payBtn").disabled = false;
    $("payBtn").textContent = "Approve and pay";
    showError(explain(err));
  }
}

async function lookup(ev) {
  ev.preventDefault();
  showError("");
  try {
    requireReady();
    const id = ev.target.id.value;
    const inv = await invoice.getInvoice(id);
    $("lookupOut").textContent = JSON.stringify({
      id,
      merchant: inv.merchant,
      payee: inv.payee,
      payeeName: inv.payeeName,
      amount: fmtUnits(inv.amount) + " tUSD8",
      memo: inv.memo,
      createdAt: new Date(Number(inv.createdAt) * 1000).toISOString(),
      expiresAt: new Date(Number(inv.expiresAt) * 1000).toISOString(),
      payerRestriction: inv.payerRestriction,
      paidBy: inv.paidBy,
      paidAt: inv.paidAt > 0 ? new Date(Number(inv.paidAt) * 1000).toISOString() : null,
      cancelled: inv.cancelled,
      status: statusText(inv)
    }, null, 2);
  } catch (err) {
    showError(explain(err));
  }
}

function setupTabs() {
  document.querySelectorAll(".tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach((b) => b.classList.remove("on"));
      document.querySelectorAll(".panel").forEach((p) => p.classList.remove("on"));
      btn.classList.add("on");
      $(btn.dataset.tab).classList.add("on");
    });
  });
}

window.addEventListener("DOMContentLoaded", () => {
  if (!isConfigured()) $("configWarn").classList.remove("hidden");
  setupTabs();
  $("connectBtn").addEventListener("click", () => connect().catch((e) => showError(e.message)));
  $("useMe").addEventListener("click", () => {
    if (!account) { showError("Connect a wallet first."); return; }
    $("payeeInput").value = account;
  });
  $("createForm").addEventListener("submit", createInvoice);
  $("loadForm").addEventListener("submit", (e) => {
    e.preventDefault();
    loadPay($("payIdInput").value).catch((err) => showError(err.shortMessage || err.message));
  });
  $("confirmForm").addEventListener("submit", confirmPay);
  $("lookupForm").addEventListener("submit", lookup);
  const pre = qs.get("pay");
  if (pre) {
    $("payIdInput").value = pre;
    document.querySelector('[data-tab="pay"]').click();
  }
  if (window.ethereum) {
    window.ethereum.on && window.ethereum.on("chainChanged", () => location.reload());
    window.ethereum.on && window.ethereum.on("accountsChanged", () => location.reload());
  }
});
