// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {ClearnameInvoice} from "../src/ClearnameInvoice.sol";

/// @notice Deploys ClearnameInvoice against official tUSD8 on Aevum testnet.
/// @dev forge script script/Deploy.s.sol:Deploy --rpc-url $AEVUM_RPC --private-key $PRIVATE_KEY --broadcast
contract Deploy is Script {
    address public constant TUSD8 = 0x456569838f1d43009A91ebA4263147Afd7233483;

    function run() external {
        uint256 pk = vm.envUint("PRIVATE_KEY");
        vm.startBroadcast(pk);
        ClearnameInvoice invoice = new ClearnameInvoice(TUSD8);
        vm.stopBroadcast();
        console2.log("ClearnameInvoice", address(invoice));
        console2.log("tUSD8", TUSD8);
        console2.log("chainid", block.chainid);
    }
}
