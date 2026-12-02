// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title Streams
 * @notice Pay someone by the second. A sender deposits HYPE or a token for a recipient; it unlocks in a straight line
 *         from `start` to `end` (nothing before an optional cliff), and the recipient can withdraw what has unlocked
 *         whenever they like. Payroll, contributor pay, grants and subscriptions without trusting anyone to send the
 *         next payment.
 *
 *         A stream can be cancellable: then the sender can stop it at any time, getting back what hasn't unlocked
 *         while the recipient keeps everything that has. The sender can give up that right later (`renounce`), never
 *         take it back. The recipient can hand a stream to another wallet. Withdrawals always go to the recipient, so
 *         anyone may trigger one (e.g. a payroll bot).
 *
 *         `address(0)` means native HYPE. Tokens that take a fee on transfer are refused, so the recipient always gets
 *         exactly the amount streamed. A flat fee in HYPE per new stream goes to the fee vault; the owner can change
 *         it (at most `MAX_FEE`) and nothing else. Withdrawing and cancelling are free.
 */
contract Streams is Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant MAX_FEE = 1 ether;
    uint256 public constant MAX_DURATION = 10 * 365 days;
    uint256 public constant MAX_BATCH = 100;

    struct Stream {
        address sender;
        uint40 start;
        /// @notice Nothing unlocks before this (equal to `start` when there's no cliff).
        uint40 cliff;
        uint40 end;
        bool cancelable;
        bool canceled;
        address recipient;
        address token;
        uint256 amount;
        uint256 withdrawn;
        /// @notice What went back to the sender on a cancel.
        uint256 refunded;
    }

    address payable public immutable feeVault;
    uint256 public fee;
    Stream[] private _streams;
    mapping(address => uint256[]) private _bySender;
    mapping(address => uint256[]) private _byRecipient;

    event StreamCreated(
        uint256 indexed id,
        address indexed sender,
        address indexed recipient,
        address token,
        uint256 amount,
        uint40 start,
        uint40 cliff,
        uint40 end,
        bool cancelable
    );
    event Withdrawn(uint256 indexed id, address indexed recipient, uint256 amount);
    event Canceled(uint256 indexed id, uint256 refunded, uint256 recipientKeeps);
    event Renounced(uint256 indexed id);
    event Transferred(uint256 indexed id, address indexed from, address indexed to);
    event FeeSet(uint256 fee);

    error InvalidConfig();
    error BadStream();
    error BadBatch();
    error WrongValue(uint256 expected);
    error NotSender();
    error NotRecipient();
    error NotCancelable();
    error NothingToWithdraw();
    error BadAmount();
    error ShortTransfer();
    error TransferFailed();

    constructor(address owner_, address payable feeVault_, uint256 fee_) Ownable(owner_) {
        if (feeVault_ == address(0) || fee_ > MAX_FEE) revert InvalidConfig();
        feeVault = feeVault_;
        fee = fee_;
        emit FeeSet(fee_);
    }

    // ----------------------------------------------------------------- sender

    /**
     * @notice Streams `amount` of `token` to `recipient` from `start` (0 = now) to `end`. `cliff` 0 means none;
     *         otherwise nothing unlocks before it, then everything accrued since `start` does. For HYPE send `amount`
     *         plus the fee; for a token approve `amount` first and send only the fee.
     */
    function create(
        address token,
        address recipient,
        uint256 amount,
        uint40 start,
        uint40 cliff,
        uint40 end,
        bool cancelable
    ) external payable nonReentrant returns (uint256 id) {
        uint256 expected = token == address(0) ? amount + fee : fee;
        if (msg.value != expected) revert WrongValue(expected);
        _pull(token, amount);
        id = _add(token, recipient, amount, start, cliff, end, cancelable);
        if (fee != 0) _send(address(0), feeVault, fee);
    }

    /**
     * @notice The same schedule to many recipients at once (payroll): one approval and one transaction. For HYPE send
     *         the sum of `amounts` plus the fee for each stream; for a token approve the sum and send only the fees.
     */
    function createBatch(
        address token,
        address[] calldata recipients,
        uint256[] calldata amounts,
        uint40 start,
        uint40 cliff,
        uint40 end,
        bool cancelable
    ) external payable nonReentrant returns (uint256 firstId) {
        uint256 n = recipients.length;
        if (n == 0 || n > MAX_BATCH || amounts.length != n) revert BadBatch();
        uint256 total;
        for (uint256 i; i < n; ++i) {
            total += amounts[i];
        }
        uint256 fees = fee * n;
        uint256 expected = token == address(0) ? total + fees : fees;
        if (msg.value != expected) revert WrongValue(expected);
        _pull(token, total);
        firstId = _streams.length;
        for (uint256 i; i < n; ++i) {
            _add(token, recipients[i], amounts[i], start, cliff, end, cancelable);
        }
        if (fees != 0) _send(address(0), feeVault, fees);
    }

    /// @notice Stops a cancellable stream: what hasn't unlocked goes back to the sender, the recipient keeps the rest.
    function cancel(uint256 id) external nonReentrant {
        Stream storage s = _streams[id];
        if (msg.sender != s.sender) revert NotSender();
        uint256 unlocked = _unlocked(s);
        if (!s.cancelable || s.canceled || unlocked == s.amount) revert NotCancelable();
        uint256 refund = s.amount - unlocked;
        s.canceled = true;
        s.refunded = refund;
        _send(s.token, s.sender, refund);
        emit Canceled(id, refund, unlocked - s.withdrawn);
    }

    /// @notice Gives up the right to cancel: the stream will run to the end. Can't be undone.
    function renounce(uint256 id) external {
        Stream storage s = _streams[id];
        if (msg.sender != s.sender) revert NotSender();
        if (!s.cancelable || s.canceled) revert NotCancelable();
        s.cancelable = false;
        emit Renounced(id);
    }

    // -------------------------------------------------------------- recipient

    /// @notice Sends `amount` (0 = everything unlocked so far) to the stream's recipient. Anyone may call it.
    function withdraw(uint256 id, uint256 amount) external nonReentrant returns (uint256 sent) {
        Stream storage s = _streams[id];
        uint256 available = _unlocked(s) - s.withdrawn;
        if (available == 0) revert NothingToWithdraw();
        sent = amount == 0 ? available : amount;
        if (sent > available) revert BadAmount();
        s.withdrawn += sent;
        _send(s.token, s.recipient, sent);
        emit Withdrawn(id, s.recipient, sent);
    }

    /// @notice Hands the stream (everything not yet withdrawn, and what's still to come) to another wallet.
    function transfer(uint256 id, address to) external {
        Stream storage s = _streams[id];
        if (msg.sender != s.recipient) revert NotRecipient();
        if (to == address(0) || to == address(this) || to == s.recipient) revert BadStream();
        s.recipient = to;
        _byRecipient[to].push(id);
        emit Transferred(id, msg.sender, to);
    }

    // ------------------------------------------------------------------ views

    function streamCount() external view returns (uint256) {
        return _streams.length;
    }

    function getStream(uint256 id) external view returns (Stream memory) {
        return _streams[id];
    }

    /// @notice How much has unlocked so far (after a cancel: what the recipient kept).
    function unlocked(uint256 id) external view returns (uint256) {
        return _unlocked(_streams[id]);
    }

    /// @notice What the recipient can withdraw right now.
    function withdrawable(uint256 id) external view returns (uint256) {
        Stream storage s = _streams[id];
        return _unlocked(s) - s.withdrawn;
    }

    /// @notice Streams this wallet created.
    function streamsBySender(address a) external view returns (uint256[] memory) {
        return _bySender[a];
    }

    /// @notice Streams this wallet has received (including ones it later handed on; check `recipient`).
    function streamsByRecipient(address a) external view returns (uint256[] memory) {
        return _byRecipient[a];
    }

    function setFee(uint256 f) external onlyOwner {
        if (f > MAX_FEE) revert InvalidConfig();
        fee = f;
        emit FeeSet(f);
    }

    // --------------------------------------------------------------- internal

    function _add(
        address token,
        address recipient,
        uint256 amount,
        uint40 start,
        uint40 cliff,
        uint40 end,
        bool cancelable
    ) private returns (uint256 id) {
        if (start == 0) start = uint40(block.timestamp);
        if (cliff == 0) cliff = start;
        if (
            recipient == address(0) || recipient == address(this) || recipient == msg.sender || amount == 0
                || start < block.timestamp || end <= start || end - start > MAX_DURATION || cliff < start || cliff > end
        ) revert BadStream();
        id = _streams.length;
        _streams.push(
            Stream({
                sender: msg.sender,
                start: start,
                cliff: cliff,
                end: end,
                cancelable: cancelable,
                canceled: false,
                recipient: recipient,
                token: token,
                amount: amount,
                withdrawn: 0,
                refunded: 0
            })
        );
        _bySender[msg.sender].push(id);
        _byRecipient[recipient].push(id);
        emit StreamCreated(id, msg.sender, recipient, token, amount, start, cliff, end, cancelable);
    }

    function _unlocked(Stream storage s) private view returns (uint256) {
        if (s.canceled) return s.amount - s.refunded;
        uint256 t = block.timestamp;
        if (t < s.cliff) return 0;
        if (t >= s.end) return s.amount;
        return Math.mulDiv(s.amount, t - s.start, s.end - s.start);
    }

    function _pull(address token, uint256 amount) private {
        if (token == address(0) || amount == 0) return;
        uint256 before = IERC20(token).balanceOf(address(this));
        IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
        if (IERC20(token).balanceOf(address(this)) - before != amount) revert ShortTransfer();
    }

    function _send(address token, address to, uint256 amount) private {
        if (token != address(0)) return IERC20(token).safeTransfer(to, amount);
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }
}
