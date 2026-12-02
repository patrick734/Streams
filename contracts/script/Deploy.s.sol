// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Script, console2} from "forge-std/Script.sol";
import {StreamFeeVault} from "../src/StreamFeeVault.sol";
import {Streams} from "../src/Streams.sol";

/**
 * Deploys Streams on Elysium mainnet: the fee vault and the streams contract. The fee defaults to 0.02 HYPE per new
 * stream.
 *
 *   forge script script/Deploy.s.sol --rpc-url <elysium rpc> --broadcast --account <keystore>
 */
contract Deploy is Script {
    function run() external returns (StreamFeeVault vault, Streams streams) {
        if (block.chainid != 99901 && !vm.envOr("ALLOW_OTHER_CHAIN", false)) {
            revert("Not Elysium mainnet (chain 99901)");
        }
        vm.startBroadcast();
        address owner = vm.envOr("OWNER", msg.sender);
        address treasury = vm.envOr("TREASURY", owner);
        vault = new StreamFeeVault(owner, treasury);
        streams = new Streams(owner, payable(address(vault)), vm.envOr("STREAM_FEE", uint256(0.02 ether)));
        vm.stopBroadcast();
        console2.log("StreamFeeVault:", address(vault));
        console2.log("Streams:       ", address(streams));
        console2.log("Owner:", owner, "Treasury:", treasury);
        console2.log("Deployed at block (approx):", block.number);
    }
}
