// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {StreamFeeVault} from "../src/StreamFeeVault.sol";
import {Streams} from "../src/Streams.sol";

contract Coin is ERC20 {
    constructor() ERC20("Coin", "COIN") {
        _mint(msg.sender, 1e30);
    }
}

contract TaxCoin is ERC20 {
    constructor() ERC20("Tax", "TAX") {
        _mint(msg.sender, 1e30);
    }

    function _update(address from, address to, uint256 value) internal override {
        if (from != address(0) && to != address(0)) {
            super._update(from, address(0xdead), value / 100);
            value -= value / 100;
        }
        super._update(from, to, value);
    }
}

contract StreamsTest is Test {
    StreamFeeVault vault;
    Streams streams;
    Coin coin;
    address owner = makeAddr("owner");
    address treasury = makeAddr("treasury");
    address sender = makeAddr("sender");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    address constant HYPE = address(0);
    uint256 constant FEE = 0.02 ether;
    uint40 t0;

    function setUp() public {
        vm.warp(1_800_000_000);
        t0 = uint40(block.timestamp);
        vault = new StreamFeeVault(owner, treasury);
        streams = new Streams(owner, payable(address(vault)), FEE);
        coin = new Coin();
        coin.transfer(sender, 1e24);
        vm.deal(sender, 1000 ether);
        vm.prank(sender);
        coin.approve(address(streams), type(uint256).max);
    }

    function _coinStream(uint256 amount, uint40 cliff, uint40 end, bool cancelable) internal returns (uint256) {
        vm.prank(sender);
        return streams.create{value: FEE}(address(coin), alice, amount, 0, cliff, end, cancelable);
    }

    function test_tokenStreamUnlocksLinearly() public {
        uint256 id = _coinStream(1000e18, 0, t0 + 1000, true);
        assertEq(coin.balanceOf(address(streams)), 1000e18);
        assertEq(address(vault).balance, FEE);
        assertEq(streams.withdrawable(id), 0);

        vm.warp(t0 + 250);
        assertEq(streams.withdrawable(id), 250e18);
        vm.prank(bob); // anyone can trigger it; it always goes to the recipient
        streams.withdraw(id, 0);
        assertEq(coin.balanceOf(alice), 250e18);

        vm.warp(t0 + 600);
        vm.prank(alice);
        streams.withdraw(id, 100e18);
        assertEq(coin.balanceOf(alice), 350e18);
        assertEq(streams.withdrawable(id), 250e18);

        vm.warp(t0 + 5000);
        streams.withdraw(id, 0);
        assertEq(coin.balanceOf(alice), 1000e18);
        assertEq(coin.balanceOf(address(streams)), 0);
        vm.expectRevert(Streams.NothingToWithdraw.selector);
        streams.withdraw(id, 0);
    }

    function test_hypeStreamAndValueChecks() public {
        vm.prank(sender);
        vm.expectRevert(abi.encodeWithSelector(Streams.WrongValue.selector, 10 ether + FEE));
        streams.create{value: 10 ether}(HYPE, alice, 10 ether, 0, 0, t0 + 100, false);
        vm.prank(sender);
        uint256 id = streams.create{value: 10 ether + FEE}(HYPE, alice, 10 ether, 0, 0, t0 + 100, false);
        vm.warp(t0 + 30);
        streams.withdraw(id, 0);
        assertEq(alice.balance, 3 ether);
        vm.warp(t0 + 40);
        vm.expectRevert(Streams.BadAmount.selector);
        streams.withdraw(id, 2 ether);
    }

    function test_cliffAndLaterStart() public {
        vm.prank(sender);
        uint256 id = streams.create{value: FEE}(address(coin), alice, 1200e18, t0 + 100, t0 + 400, t0 + 1300, true);
        vm.warp(t0 + 399);
        assertEq(streams.withdrawable(id), 0);
        vm.warp(t0 + 400); // the cliff releases everything accrued since start
        assertEq(streams.withdrawable(id), 300e18);
        vm.warp(t0 + 1300);
        assertEq(streams.withdrawable(id), 1200e18);
    }

    function test_cancelSplitsAndRecipientKeepsUnlocked() public {
        uint256 id = _coinStream(1000e18, 0, t0 + 1000, true);
        vm.warp(t0 + 300);
        streams.withdraw(id, 100e18);
        vm.prank(alice);
        vm.expectRevert(Streams.NotSender.selector);
        streams.cancel(id);
        uint256 before = coin.balanceOf(sender);
        vm.prank(sender);
        streams.cancel(id);
        assertEq(coin.balanceOf(sender) - before, 700e18);
        vm.warp(t0 + 900); // nothing more unlocks after a cancel
        assertEq(streams.withdrawable(id), 200e18);
        streams.withdraw(id, 0);
        assertEq(coin.balanceOf(alice), 300e18);
        assertEq(coin.balanceOf(address(streams)), 0);
        vm.prank(sender);
        vm.expectRevert(Streams.NotCancelable.selector);
        streams.cancel(id);
    }

    function test_cancelBeforeStartRefundsAll() public {
        vm.prank(sender);
        uint256 id = streams.create{value: 5 ether + FEE}(HYPE, alice, 5 ether, t0 + 1 days, 0, t0 + 2 days, true);
        uint256 before = sender.balance;
        vm.prank(sender);
        streams.cancel(id);
        assertEq(sender.balance - before, 5 ether);
        vm.expectRevert(Streams.NothingToWithdraw.selector);
        streams.withdraw(id, 0);
    }

    function test_notCancelableRenounceAndFinished() public {
        uint256 fixedId = _coinStream(100e18, 0, t0 + 100, false);
        vm.prank(sender);
        vm.expectRevert(Streams.NotCancelable.selector);
        streams.cancel(fixedId);

        uint256 id = _coinStream(100e18, 0, t0 + 100, true);
        vm.prank(alice);
        vm.expectRevert(Streams.NotSender.selector);
        streams.renounce(id);
        vm.prank(sender);
        streams.renounce(id);
        assertFalse(streams.getStream(id).cancelable);
        vm.prank(sender);
        vm.expectRevert(Streams.NotCancelable.selector);
        streams.cancel(id);

        uint256 done = _coinStream(100e18, 0, t0 + 100, true);
        vm.warp(t0 + 100);
        vm.prank(sender);
        vm.expectRevert(Streams.NotCancelable.selector);
        streams.cancel(done);
    }

    function test_transferMovesFuturePayments() public {
        uint256 id = _coinStream(1000e18, 0, t0 + 1000, true);
        vm.warp(t0 + 100);
        vm.prank(bob);
        vm.expectRevert(Streams.NotRecipient.selector);
        streams.transfer(id, bob);
        vm.prank(alice);
        streams.transfer(id, bob);
        vm.warp(t0 + 1000);
        streams.withdraw(id, 0);
        assertEq(coin.balanceOf(bob), 1000e18); // the unwithdrawn part goes along with it
        assertEq(streams.streamsByRecipient(bob)[0], id);
        assertEq(streams.streamsByRecipient(alice)[0], id);
    }

    function test_batchPayroll() public {
        address[] memory to = new address[](3);
        uint256[] memory amt = new uint256[](3);
        (to[0], to[1], to[2]) = (alice, bob, makeAddr("carol"));
        (amt[0], amt[1], amt[2]) = (1 ether, 2 ether, 3 ether);
        vm.prank(sender);
        vm.expectRevert(abi.encodeWithSelector(Streams.WrongValue.selector, 6 ether + 3 * FEE));
        streams.createBatch{value: 6 ether + FEE}(HYPE, to, amt, 0, 0, t0 + 30 days, true);
        vm.prank(sender);
        uint256 first = streams.createBatch{value: 6 ether + 3 * FEE}(HYPE, to, amt, 0, 0, t0 + 30 days, true);
        assertEq(streams.streamCount(), 3);
        assertEq(streams.getStream(first + 2).amount, 3 ether);
        assertEq(streams.streamsBySender(sender).length, 3);
        assertEq(address(vault).balance, 3 * FEE);
        assertEq(address(streams).balance, 6 ether);

        vm.prank(sender);
        uint256 t = streams.createBatch{value: 3 * FEE}(address(coin), to, amt, 0, 0, t0 + 30 days, false);
        assertEq(coin.balanceOf(address(streams)), 6 ether);
        assertEq(t, 3);
    }

    function test_rejectsBadStreams() public {
        vm.startPrank(sender);
        vm.expectRevert(Streams.BadStream.selector);
        streams.create{value: FEE}(address(coin), sender, 1, 0, 0, t0 + 10, true); // to yourself
        vm.expectRevert(Streams.BadStream.selector);
        streams.create{value: FEE}(address(coin), alice, 1, 0, 0, t0, true); // ends now
        vm.expectRevert(Streams.BadStream.selector);
        streams.create{value: FEE}(address(coin), alice, 1, t0 - 1, 0, t0 + 10, true); // starts in the past
        vm.expectRevert(Streams.BadStream.selector);
        streams.create{value: FEE}(address(coin), alice, 1, 0, t0 + 11, t0 + 10, true); // cliff after end
        vm.expectRevert(Streams.BadStream.selector);
        streams.create{value: FEE}(address(coin), alice, 1, 0, 0, t0 + 3651 days, true); // too long
        TaxCoin tax = new TaxCoin();
        tax.approve(address(streams), type(uint256).max);
        vm.stopPrank();
        vm.prank(sender);
        vm.expectRevert(Streams.ShortTransfer.selector);
        streams.create{value: FEE}(address(tax), alice, 1e18, 0, 0, t0 + 10, true);
    }

    function test_feeAndVault() public {
        vm.prank(owner);
        vm.expectRevert(Streams.InvalidConfig.selector);
        streams.setFee(1.1 ether);
        vm.prank(owner);
        streams.setFee(0);
        vm.prank(sender);
        streams.create(address(coin), alice, 1e18, 0, 0, t0 + 10, true);
        vm.prank(alice);
        vm.expectRevert();
        streams.setFee(1);
        vm.prank(owner);
        streams.setFee(FEE);
        _coinStream(1e18, 0, t0 + 10, true);
        vault.withdraw();
        assertEq(treasury.balance, FEE);
    }

    /// Whatever the timing of withdrawals and a cancel, the tokens add up and the recipient never gets more than unlocked.
    function testFuzz_conservation(uint96 amount, uint32 dur, uint32 w1, uint32 c, uint32 w2, bool doCancel) public {
        amount = uint96(bound(amount, 1, 1e24));
        dur = uint32(bound(dur, 1, 3650 days));
        uint256 id = _coinStream(amount, 0, t0 + dur, true);
        vm.warp(t0 + bound(w1, 0, dur));
        if (streams.withdrawable(id) > 0) streams.withdraw(id, 0);
        vm.warp(block.timestamp + bound(c, 0, dur));
        uint256 refunded;
        if (doCancel && streams.unlocked(id) < amount) {
            uint256 b = coin.balanceOf(sender);
            vm.prank(sender);
            streams.cancel(id);
            refunded = coin.balanceOf(sender) - b;
        }
        vm.warp(block.timestamp + bound(w2, 0, 2 * uint256(dur)));
        if (streams.withdrawable(id) > 0) streams.withdraw(id, 0);
        Streams.Stream memory s = streams.getStream(id);
        assertEq(coin.balanceOf(alice) + refunded + coin.balanceOf(address(streams)), amount);
        assertLe(coin.balanceOf(alice), streams.unlocked(id));
        assertEq(s.refunded, refunded);
        if (!s.canceled && block.timestamp >= t0 + dur) assertEq(coin.balanceOf(alice), amount);
    }
}
