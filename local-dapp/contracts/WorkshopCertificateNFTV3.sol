// SPDX-License-Identifier: MIT
// WorkshopCertificateNFT v3 — hardened.
// - Solidity 0.8.30, EVM "osaka" (MST chain upgraded), OpenZeppelin Contracts v5.6.1
//
// Changes vs v2 (see SECURITY notes in README / review):
//  1. Only ISSUER_ROLE can mint (no public mint -> no forged certificates).
//  2. Roles split: DEFAULT_ADMIN_ROLE (cold owner wallet) vs ISSUER_ROLE (relayer hot wallet).
//     A leaked relayer key can only issue/revoke, and the admin can revoke its role.
//  3. Soulbound: certificates cannot be transferred or approved.
//  4. Revocation: issuer/admin can revoke; record stays on-chain with reason; isValid() reflects it.
//  5. Colleges registered only by admin; names normalised (trim, collapse spaces, lowercase)
//     so "DSCE " / "dsce" can't create duplicate college IDs.
//  6. State written before mint, and _mint (no receiver callback) -> no reentrancy surface.
//  7. tokenURI updatable only by issuer; input length limits; dataHash must be unique.
//  8. Pausable emergency stop.
//  9. One certificate per student: studentKey = HMAC(college, USN) computed by the relayer with a
//     secret salt — the USN itself never touches the chain. Revoking frees the key for re-issue.
// 10. Idempotency: dataHash is derived from the client's request ID; a retried request maps to the
//     same token (tokenIdByDataHash) instead of minting twice.
// 11. Daily issuing cap (admin-adjustable) bounds the damage of a leaked access code / relayer key.
pragma solidity 0.8.30;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {ERC721URIStorage} from "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

contract WorkshopCertificateNFTV3 is ERC721URIStorage, AccessControl, Pausable {
    using Strings for uint256;

    bytes32 public constant ISSUER_ROLE = keccak256("ISSUER_ROLE");

    uint256 public constant MAX_NAME_LEN = 100;
    uint256 public constant MAX_COLLEGE_LEN = 150;
    uint256 public constant MAX_EVENT_LEN = 64;
    uint256 public constant MAX_URI_LEN = 4000;

    struct College {
        uint256 number;
        string collegeId;
        string name;
        uint256 studentCount;
        bool active;
    }

    struct Certificate {
        string certificateId;
        string studentId;
        string studentName;
        string collegeId;
        string collegeName;
        string eventId;
        bytes32 dataHash;
        bytes32 studentKey;
        uint256 issueDate;
        address mintedTo;
        bool revoked;
        string revokeReason;
    }

    uint256 private _tokenIdCounter;
    uint256 public collegeCount;

    mapping(bytes32 => uint256) public collegeNumberByKey; // normalised-name hash => number
    mapping(uint256 => College) private _colleges;
    mapping(uint256 => Certificate) private _certs;
    mapping(string => uint256) public tokenIdByCertificateId;
    mapping(bytes32 => uint256) public tokenIdByDataHash;   // request idempotency
    mapping(bytes32 => uint256) public tokenIdByStudentKey; // one active certificate per student

    uint256 public dailyCap;                         // max certificates per UTC day (0 = issuing blocked)
    mapping(uint256 => uint256) public issuedOnDay;  // day index => count

    event CollegeRegistered(uint256 indexed number, string collegeId, string name);
    event CollegeStatusChanged(uint256 indexed number, bool active);
    event CertificateMinted(
        uint256 indexed tokenId,
        address indexed recipient,
        string certificateId,
        string studentId,
        string studentName,
        string collegeId,
        string collegeName
    );
    event CertificateRevoked(uint256 indexed tokenId, string certificateId, string reason);
    event DailyCapChanged(uint256 oldCap, uint256 newCap);

    error Soulbound();

    constructor(address admin, address issuer) ERC721("Workshop Certificate", "WCCERT") {
        require(admin != address(0), "Admin required");
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        if (issuer != address(0)) _grantRole(ISSUER_ROLE, issuer);
        dailyCap = 500;
        emit DailyCapChanged(0, 500);
    }

    // ------------------------------------------------------------------ helpers

    function _pad(uint256 v, uint256 width) internal pure returns (string memory) {
        bytes memory s = bytes(v.toString());
        if (s.length >= width) return string(s);
        bytes memory out = new bytes(width);
        uint256 zeros = width - s.length;
        for (uint256 i = 0; i < width; i++) out[i] = i < zeros ? bytes1("0") : s[i - zeros];
        return string(out);
    }

    /// Trim, collapse internal whitespace, lowercase ASCII. Used only for the lookup key.
    function normalize(string memory input) public pure returns (string memory) {
        bytes memory b = bytes(input);
        bytes memory out = new bytes(b.length);
        uint256 n;
        bool pendingSpace;
        for (uint256 i = 0; i < b.length; i++) {
            bytes1 ch = b[i];
            bool isSpace = ch == 0x20 || ch == 0x09 || ch == 0x0a || ch == 0x0d;
            if (isSpace) {
                if (n > 0) pendingSpace = true;
                continue;
            }
            if (pendingSpace) {
                out[n++] = 0x20;
                pendingSpace = false;
            }
            if (ch >= 0x41 && ch <= 0x5a) ch = bytes1(uint8(ch) + 32);
            out[n++] = ch;
        }
        assembly ("memory-safe") {
            mstore(out, n)
        }
        return string(out);
    }

    function collegeKey(string memory name) public pure returns (bytes32) {
        return keccak256(bytes(normalize(name)));
    }

    // ------------------------------------------------------------------ colleges (admin)

    function registerCollege(string calldata name) external onlyRole(DEFAULT_ADMIN_ROLE) returns (string memory) {
        string memory norm = normalize(name);
        uint256 len = bytes(norm).length;
        require(len > 0 && len <= MAX_COLLEGE_LEN, "Bad college name");
        bytes32 key = keccak256(bytes(norm));
        require(collegeNumberByKey[key] == 0, "College exists");

        uint256 number = ++collegeCount;
        collegeNumberByKey[key] = number;
        string memory cid = string.concat("COL-", _pad(number, 4));
        _colleges[number] = College(number, cid, name, 0, true);
        emit CollegeRegistered(number, cid, name);
        return cid;
    }

    function setCollegeActive(uint256 number, bool active) external onlyRole(DEFAULT_ADMIN_ROLE) {
        require(number > 0 && number <= collegeCount, "No such college");
        _colleges[number].active = active;
        emit CollegeStatusChanged(number, active);
    }

    function getCollege(uint256 number) external view returns (College memory) {
        return _colleges[number];
    }

    function getCollegeByName(string calldata name) external view returns (College memory) {
        return _colleges[collegeNumberByKey[collegeKey(name)]];
    }

    // ------------------------------------------------------------------ issuing

    function issueCertificate(
        address to,
        string calldata studentName,
        uint256 collegeNumber,
        bytes32 studentKey,
        string calldata eventId,
        bytes32 dataHash,
        string calldata tokenURI_
    ) external onlyRole(ISSUER_ROLE) whenNotPaused returns (uint256 tokenId) {
        require(to != address(0), "Recipient required");
        uint256 nameLen = bytes(studentName).length;
        require(nameLen > 0 && nameLen <= MAX_NAME_LEN, "Bad student name");
        uint256 evLen = bytes(eventId).length;
        require(evLen > 0 && evLen <= MAX_EVENT_LEN, "Bad event");
        uint256 uriLen = bytes(tokenURI_).length;
        require(uriLen > 0 && uriLen <= MAX_URI_LEN, "Bad token URI");
        require(dataHash != bytes32(0), "Bad data hash");
        require(tokenIdByDataHash[dataHash] == 0, "Duplicate request");
        require(studentKey != bytes32(0), "Student key required");
        require(tokenIdByStudentKey[studentKey] == 0, "Already claimed");
        uint256 day = block.timestamp / 1 days;
        require(issuedOnDay[day] < dailyCap, "Daily cap reached");

        College storage col = _colleges[collegeNumber];
        require(col.number != 0, "Unknown college");
        require(col.active, "College inactive");

        // ---- effects (all state before the mint) ----
        issuedOnDay[day] += 1;
        col.studentCount += 1;
        tokenId = ++_tokenIdCounter;
        tokenIdByDataHash[dataHash] = tokenId;
        tokenIdByStudentKey[studentKey] = tokenId;

        string memory colTag = string.concat("COL", _pad(collegeNumber, 4));
        string memory studentId = string.concat("STU-", colTag, "-", _pad(col.studentCount, 6));
        string memory certId = string.concat("CERT-", colTag, "-", _pad(tokenId, 6));

        _certs[tokenId] = Certificate(
            certId, studentId, studentName, col.collegeId, col.name,
            eventId, dataHash, studentKey, block.timestamp, to, false, ""
        );
        tokenIdByCertificateId[certId] = tokenId;

        // ---- interaction-free mint (no onERC721Received callback) ----
        _mint(to, tokenId);
        _setTokenURI(tokenId, tokenURI_);

        emit CertificateMinted(tokenId, to, certId, studentId, studentName, col.collegeId, col.name);
    }

    function revokeCertificate(uint256 tokenId, string calldata reason) external {
        require(hasRole(ISSUER_ROLE, msg.sender) || hasRole(DEFAULT_ADMIN_ROLE, msg.sender), "Not allowed");
        require(_ownerOf(tokenId) != address(0), "No such token");
        Certificate storage c = _certs[tokenId];
        require(!c.revoked, "Already revoked");
        c.revoked = true;
        c.revokeReason = reason;
        // Free the student's slot so a corrected certificate can be issued.
        if (tokenIdByStudentKey[c.studentKey] == tokenId) delete tokenIdByStudentKey[c.studentKey];
        emit CertificateRevoked(tokenId, c.certificateId, reason);
    }

    function setTokenURI(uint256 tokenId, string calldata uri) external onlyRole(ISSUER_ROLE) {
        require(_ownerOf(tokenId) != address(0), "No such token");
        uint256 len = bytes(uri).length;
        require(len > 0 && len <= MAX_URI_LEN, "Bad token URI");
        _setTokenURI(tokenId, uri);
    }

    function setDailyCap(uint256 newCap) external onlyRole(DEFAULT_ADMIN_ROLE) {
        emit DailyCapChanged(dailyCap, newCap);
        dailyCap = newCap;
    }

    function issuedToday() external view returns (uint256) {
        return issuedOnDay[block.timestamp / 1 days];
    }

    function pause() external onlyRole(DEFAULT_ADMIN_ROLE) { _pause(); }
    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) { _unpause(); }

    // ------------------------------------------------------------------ views

    function getCertificate(uint256 tokenId) external view returns (Certificate memory) {
        require(_ownerOf(tokenId) != address(0), "No such token");
        return _certs[tokenId];
    }

    function isValid(uint256 tokenId) external view returns (bool) {
        return _ownerOf(tokenId) != address(0) && !_certs[tokenId].revoked;
    }

    function totalMinted() external view returns (uint256) { return _tokenIdCounter; }
    function totalSupply() external view returns (uint256) { return _tokenIdCounter; }

    // ------------------------------------------------------------------ soulbound

    /// Only mint (from == 0) is allowed; transfers revert. (No burn path is exposed.)
    function _update(address to, uint256 tokenId, address auth) internal override returns (address) {
        address from = _ownerOf(tokenId);
        if (from != address(0) && to != address(0)) revert Soulbound();
        return super._update(to, tokenId, auth);
    }

    function approve(address, uint256) public pure override(ERC721, IERC721) { revert Soulbound(); }
    function setApprovalForAll(address, bool) public pure override(ERC721, IERC721) { revert Soulbound(); }

    // ------------------------------------------------------------------ interfaces

    function supportsInterface(bytes4 interfaceId)
        public
        view
        override(ERC721URIStorage, AccessControl)
        returns (bool)
    {
        return super.supportsInterface(interfaceId);
    }
}
