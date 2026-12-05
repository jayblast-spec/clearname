// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title ClearnameInvoice
/// @notice tUSD8 invoices that cannot be paid until the payer types the payee's
///         registered name and the last four hex characters of the payee address.
/// @dev Compiles for the Shanghai EVM used by QDay Aevum testnet (chain 44005).
contract ClearnameInvoice {
    uint256 public constant MAX_NAME_LENGTH = 80;
    uint256 public constant MAX_MEMO_LENGTH = 280;

    IERC20 public immutable token;

    struct Invoice {
        address merchant;
        address payee;
        uint128 amount;
        uint64 createdAt;
        uint64 expiresAt;
        address payerRestriction;
        address paidBy;
        uint64 paidAt;
        bool cancelled;
        string payeeName;
        string memo;
    }

    uint256 public nextId;
    mapping(uint256 => Invoice) private _invoices;

    event InvoiceCreated(
        uint256 indexed id,
        address indexed merchant,
        address indexed payee,
        uint256 amount,
        uint64 expiresAt
    );
    event InvoiceCancelled(uint256 indexed id);
    event InvoicePaid(
        uint256 indexed id,
        address indexed payer,
        address indexed payee,
        uint256 amount,
        string confirmedName
    );

    error ZeroAddress();
    error ZeroAmount();
    error EmptyName();
    error NameTooLong();
    error MemoTooLong();
    error BadExpiry();
    error UnknownInvoice();
    error AlreadyPaid();
    error AlreadyCancelled();
    error Expired();
    error NotMerchant();
    error WrongPayer();
    error NameMismatch();
    error AddressTailMismatch();
    error TransferFailed();

    constructor(address token_) {
        if (token_ == address(0)) revert ZeroAddress();
        token = IERC20(token_);
    }

    /// @notice Create an invoice. `payee` receives the tUSD8. `payeeName` is the
    ///         Confirmation of Payee name the payer must type exactly. Pass
    ///         `payerRestriction` as the zero address to let anyone pay.
    function createInvoice(
        address payee,
        string calldata payeeName,
        uint128 amount,
        uint64 expiresAt,
        address payerRestriction,
        string calldata memo
    ) external returns (uint256 id) {
        if (payee == address(0)) revert ZeroAddress();
        if (amount == 0) revert ZeroAmount();
        if (bytes(payeeName).length == 0) revert EmptyName();
        if (bytes(payeeName).length > MAX_NAME_LENGTH) revert NameTooLong();
        if (bytes(memo).length > MAX_MEMO_LENGTH) revert MemoTooLong();
        if (expiresAt <= block.timestamp) revert BadExpiry();

        id = ++nextId;
        _invoices[id] = Invoice({
            merchant: msg.sender,
            payee: payee,
            amount: amount,
            createdAt: uint64(block.timestamp),
            expiresAt: expiresAt,
            payerRestriction: payerRestriction,
            paidBy: address(0),
            paidAt: 0,
            cancelled: false,
            payeeName: payeeName,
            memo: memo
        });

        emit InvoiceCreated(id, msg.sender, payee, amount, expiresAt);
    }

    /// @notice Cancel an unpaid invoice. Only the merchant who created it can cancel.
    function cancel(uint256 id) external {
        Invoice storage inv = _requireInvoice(id);
        if (msg.sender != inv.merchant) revert NotMerchant();
        if (inv.paidBy != address(0)) revert AlreadyPaid();
        if (inv.cancelled) revert AlreadyCancelled();
        inv.cancelled = true;
        emit InvoiceCancelled(id);
    }

    /// @notice Pay an invoice in tUSD8. `confirmedName` must match the payee name
    ///         exactly, including spaces and letter case. `payeeTail` must be the
    ///         last two bytes of the payee address (the last four hex characters).
    function pay(uint256 id, string calldata confirmedName, bytes2 payeeTail) external {
        Invoice storage inv = _requireInvoice(id);
        if (inv.paidBy != address(0)) revert AlreadyPaid();
        if (inv.cancelled) revert AlreadyCancelled();
        if (block.timestamp > inv.expiresAt) revert Expired();
        if (inv.payerRestriction != address(0) && msg.sender != inv.payerRestriction) {
            revert WrongPayer();
        }
        if (keccak256(bytes(confirmedName)) != keccak256(bytes(inv.payeeName))) {
            revert NameMismatch();
        }
        if (payeeTail != addressTail(inv.payee)) revert AddressTailMismatch();

        inv.paidBy = msg.sender;
        inv.paidAt = uint64(block.timestamp);

        if (!token.transferFrom(msg.sender, inv.payee, inv.amount)) revert TransferFailed();

        emit InvoicePaid(id, msg.sender, inv.payee, inv.amount, confirmedName);
    }

    function getInvoice(uint256 id) external view returns (Invoice memory) {
        if (id == 0 || id > nextId) revert UnknownInvoice();
        return _invoices[id];
    }

    /// @notice Last two bytes of an address, i.e. the last four hex characters.
    function addressTail(address account) public pure returns (bytes2) {
        return bytes2(uint16(uint160(account)));
    }

    function _requireInvoice(uint256 id) private view returns (Invoice storage inv) {
        if (id == 0 || id > nextId) revert UnknownInvoice();
        inv = _invoices[id];
    }
}

interface IERC20 {
    function transferFrom(address from, address to, uint256 value) external returns (bool);
}
