// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {ClearnameInvoice} from "../src/ClearnameInvoice.sol";
import {MockUSD8} from "../src/mocks/MockUSD8.sol";

contract ClearnameInvoiceTest is Test {
    ClearnameInvoice internal invoices;
    MockUSD8 internal token;

    address internal merchant = makeAddr("merchant");
    address internal payee = makeAddr("payee");
    address internal payer = makeAddr("payer");
    address internal stranger = makeAddr("stranger");

    uint128 internal constant AMOUNT = 25_000_000; // 25 tUSD8, 6 decimals

    function setUp() public {
        token = new MockUSD8();
        invoices = new ClearnameInvoice(address(token));
        token.mint(payer, 100_000_000);
        vm.prank(payer);
        token.approve(address(invoices), type(uint256).max);
    }

    function _expiry() internal view returns (uint64) {
        return uint64(block.timestamp + 7 days);
    }

    function _create() internal returns (uint256 id) {
        vm.prank(merchant);
        id = invoices.createInvoice(payee, "Acme Studio", AMOUNT, _expiry(), address(0), "Design invoice 14");
    }

    function test_createAndPay() public {
        uint256 id = _create();
        bytes2 tail = invoices.addressTail(payee);

        vm.prank(payer);
        invoices.pay(id, "Acme Studio", tail);

        ClearnameInvoice.Invoice memory inv = invoices.getInvoice(id);
        assertEq(inv.paidBy, payer);
        assertEq(token.balanceOf(payee), AMOUNT);
        assertEq(token.balanceOf(payer), 100_000_000 - AMOUNT);
    }

    function test_revertOnWrongName() public {
        uint256 id = _create();
        bytes2 tail = invoices.addressTail(payee);
        vm.prank(payer);
        vm.expectRevert(ClearnameInvoice.NameMismatch.selector);
        invoices.pay(id, "acme studio", tail);
    }

    function test_revertOnWrongTail() public {
        uint256 id = _create();
        vm.prank(payer);
        vm.expectRevert(ClearnameInvoice.AddressTailMismatch.selector);
        invoices.pay(id, "Acme Studio", bytes2(0x1111));
    }

    function test_revertOnExpiry() public {
        uint256 id = _create();
        bytes2 tail = invoices.addressTail(payee);
        vm.warp(block.timestamp + 8 days);
        vm.expectRevert(ClearnameInvoice.Expired.selector);
        vm.prank(payer);
        invoices.pay(id, "Acme Studio", tail);
    }

    function test_merchantCanCancelUnpaid() public {
        uint256 id = _create();
        bytes2 tail = invoices.addressTail(payee);
        vm.prank(merchant);
        invoices.cancel(id);
        vm.expectRevert(ClearnameInvoice.AlreadyCancelled.selector);
        vm.prank(payer);
        invoices.pay(id, "Acme Studio", tail);
    }

    function test_strangerCannotCancel() public {
        uint256 id = _create();
        vm.prank(stranger);
        vm.expectRevert(ClearnameInvoice.NotMerchant.selector);
        invoices.cancel(id);
    }

    function test_cannotPayTwice() public {
        uint256 id = _create();
        bytes2 tail = invoices.addressTail(payee);
        vm.prank(payer);
        invoices.pay(id, "Acme Studio", tail);
        token.mint(stranger, AMOUNT);
        vm.startPrank(stranger);
        token.approve(address(invoices), AMOUNT);
        vm.expectRevert(ClearnameInvoice.AlreadyPaid.selector);
        invoices.pay(id, "Acme Studio", tail);
        vm.stopPrank();
    }

    function test_payerRestriction() public {
        bytes2 tail = invoices.addressTail(payee);
        vm.prank(merchant);
        uint256 id =
            invoices.createInvoice(payee, "Acme Studio", AMOUNT, _expiry(), payer, "Restricted");
        vm.expectRevert(ClearnameInvoice.WrongPayer.selector);
        vm.prank(stranger);
        invoices.pay(id, "Acme Studio", tail);

        vm.prank(payer);
        invoices.pay(id, "Acme Studio", tail);
        assertEq(invoices.getInvoice(id).paidBy, payer);
    }

    function test_addressTailMatchesLastFourHex() public {
        // 0x00000000000000000000000000000000000000AB -> last four hex chars are 00ab
        address sample = address(uint160(0xAB));
        assertEq(invoices.addressTail(sample), bytes2(hex"00ab"));
    }

    function test_rejectEmptyNameAndZeroAmount() public {
        vm.startPrank(merchant);
        vm.expectRevert(ClearnameInvoice.EmptyName.selector);
        invoices.createInvoice(payee, "", AMOUNT, _expiry(), address(0), "");
        vm.expectRevert(ClearnameInvoice.ZeroAmount.selector);
        invoices.createInvoice(payee, "Acme Studio", 0, _expiry(), address(0), "");
        vm.expectRevert(ClearnameInvoice.ZeroAddress.selector);
        invoices.createInvoice(address(0), "Acme Studio", AMOUNT, _expiry(), address(0), "");
        vm.stopPrank();
    }

    function test_constructorRejectsZeroToken() public {
        vm.expectRevert(ClearnameInvoice.ZeroAddress.selector);
        new ClearnameInvoice(address(0));
    }
}
