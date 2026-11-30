// SPDX-License-Identifier: MIT
// WorkshopCertificateNFT v4 — gas-optimised v3.
// - Solidity 0.8.30, EVM "osaka", OpenZeppelin Contracts v5.6.1
//
// Same security model as v3 (issuer-only minting, admin/issuer split, soulbound, revocation,
// admin-only normalised colleges, pause, daily cap, one certificate per student key, request
// idempotency). What changed is what each certificate STORES:
//
//   stored per certificate : certificateId, studentId, studentName, studentKey (so revoke can free
//                            the USN), and one packed slot {collegeNumber, issueDate, revoked}.
//   by reference           : collegeId / collegeName are read from the college record (stored once
//                            per college, not copied into every certificate)
//   no longer stored       : metadata JSON (tokenURI is built on read), eventId, dataHash copy,
//                            mintedTo (== ownerOf, tokens are soulbound),
//                            certificateId => tokenId lookup (parsed from the ID on read)
//   kept as lookups        : dataHash => tokenId (idempotency), studentKey => tokenId (one per USN)
pragma solidity 0.8.30;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";

contract WorkshopCertificateNFTV4 is ERC721, AccessControl, Pausable {
    using Strings for uint256;

    bytes32 public constant ISSUER_ROLE = keccak256("ISSUER_ROLE");

    uint256 public constant MAX_NAME_LEN = 100;
    uint256 public constant MAX_COLLEGE_LEN = 150;

    struct College {
        uint256 number;
        string collegeId;
        string name;
        uint256 studentCount;
        bool active;
    }

    /// Stored record. collegeNumber + issueDate + revoked share one storage slot.
    struct CertificateRecord {
        string certificateId;
        string studentId;
        string studentName;
        uint32 collegeNumber;
        uint64 issueDate;
        bool revoked;
        bytes32 studentKey;
        string revokeReason; // empty at mint (not written); set only on revoke
    }

    /// What getCertificate() returns: the record plus the college fields resolved by reference.
    struct Certificate {
        string certificateId;
        string studentId;
        string studentName;
        string collegeId;
        string collegeName;
        uint256 issueDate;
        bool revoked;
        bytes32 studentKey;
        string revokeReason;
    }

    uint256 private _tokenIdCounter;
    uint256 public collegeCount;

    mapping(bytes32 => uint256) public collegeNumberByKey;
    mapping(uint256 => College) private _colleges;
    mapping(uint256 => CertificateRecord) private _certs;
    mapping(bytes32 => uint256) public tokenIdByDataHash;   // request idempotency
    mapping(bytes32 => uint256) public tokenIdByStudentKey; // one active certificate per student

    uint256 public dailyCap;
    mapping(uint256 => uint256) public issuedOnDay;

    event CollegeRegistered(uint256 indexed number, string collegeId, string name);
    event CollegeStatusChanged(uint256 indexed number, bool active);
    event CertificateMinted(uint256 indexed tokenId, address indexed recipient, string certificateId);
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

    /// Rejects characters that would break the on-chain JSON metadata: '"', '\' and control chars.
    function _safeText(string calldata s) internal pure returns (bool) {
        bytes calldata b = bytes(s);
        for (uint256 i = 0; i < b.length; i++) {
            bytes1 ch = b[i];
            if (ch < 0x20 || ch == 0x22 || ch == 0x5c || ch == 0x7f) return false;
        }
        return true;
    }

    /// Trim, collapse internal whitespace, lowercase ASCII. Used only for the college lookup key.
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
        require(_safeText(name), "Bad college name");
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
        bytes32 dataHash
    ) external onlyRole(ISSUER_ROLE) whenNotPaused returns (uint256 tokenId) {
        require(to != address(0), "Recipient required");
        uint256 nameLen = bytes(studentName).length;
        require(nameLen > 0 && nameLen <= MAX_NAME_LEN && _safeText(studentName), "Bad student name");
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
        uint256 studentNo = ++col.studentCount;
        tokenId = ++_tokenIdCounter;
        tokenIdByDataHash[dataHash] = tokenId;
        tokenIdByStudentKey[studentKey] = tokenId;

        string memory colTag = string.concat("COL", _pad(collegeNumber, 4));
        string memory certId = string.concat("CERT-", colTag, "-", _pad(tokenId, 6));

        CertificateRecord storage c = _certs[tokenId];
        c.certificateId = certId;
        c.studentId = string.concat("STU-", colTag, "-", _pad(studentNo, 6));
        c.studentName = studentName;
        c.collegeNumber = uint32(collegeNumber);
        c.issueDate = uint64(block.timestamp);
        c.studentKey = studentKey;
        // revoked=false and revokeReason="" are the zero defaults — nothing to write.

        // ---- interaction-free mint (no onERC721Received callback) ----
        _mint(to, tokenId);
        emit CertificateMinted(tokenId, to, certId);
    }

    function revokeCertificate(uint256 tokenId, string calldata reason) external {
        require(hasRole(ISSUER_ROLE, msg.sender) || hasRole(DEFAULT_ADMIN_ROLE, msg.sender), "Not allowed");
        require(_ownerOf(tokenId) != address(0), "No such token");
        CertificateRecord storage c = _certs[tokenId];
        require(!c.revoked, "Already revoked");
        c.revoked = true;
        c.revokeReason = reason;
        if (tokenIdByStudentKey[c.studentKey] == tokenId) delete tokenIdByStudentKey[c.studentKey];
        emit CertificateRevoked(tokenId, c.certificateId, reason);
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

    function getCertificate(uint256 tokenId) public view returns (Certificate memory) {
        require(_ownerOf(tokenId) != address(0), "No such token");
        CertificateRecord storage r = _certs[tokenId];
        College storage col = _colleges[r.collegeNumber];
        return Certificate(
            r.certificateId, r.studentId, r.studentName, col.collegeId, col.name,
            r.issueDate, r.revoked, r.studentKey, r.revokeReason
        );
    }

    /// Resolves "CERT-COL0001-000123" -> 123 by parsing the trailing number and confirming the
    /// stored ID matches exactly. Returns 0 if the ID does not exist (replaces a stored mapping).
    function tokenIdByCertificateId(string calldata certificateId) external view returns (uint256) {
        bytes calldata b = bytes(certificateId);
        if (b.length < 8 || b.length > 40) return 0;
        uint256 i = b.length;
        uint256 id;
        uint256 mul = 1;
        while (i > 0 && b[i - 1] >= "0" && b[i - 1] <= "9") {
            if (b.length - i >= 18) return 0; // guard overflow
            id += (uint8(b[i - 1]) - 48) * mul;
            mul *= 10;
            i--;
        }
        if (id == 0 || i == b.length || i == 0 || b[i - 1] != "-") return 0;
        if (_ownerOf(id) == address(0)) return 0;
        return keccak256(b) == keccak256(bytes(_certs[id].certificateId)) ? id : 0;
    }

    function isValid(uint256 tokenId) external view returns (bool) {
        return _ownerOf(tokenId) != address(0) && !_certs[tokenId].revoked;
    }

    function totalMinted() external view returns (uint256) { return _tokenIdCounter; }
    function totalSupply() external view returns (uint256) { return _tokenIdCounter; }

    /// ERC-721 metadata built on read from the stored record (nothing extra stored at mint).
    function tokenURI(uint256 tokenId) public view override returns (string memory) {
        Certificate memory c = getCertificate(tokenId);
        string memory attrs = string.concat(
            '[{"trait_type":"Student","value":"', c.studentName,
            '"},{"trait_type":"Student ID","value":"', c.studentId,
            '"},{"trait_type":"College","value":"', c.collegeName,
            '"},{"trait_type":"College ID","value":"', c.collegeId,
            '"},{"trait_type":"Certificate ID","value":"', c.certificateId,
            '"},{"display_type":"date","trait_type":"Issued On","value":', c.issueDate.toString(),
            '},{"trait_type":"Status","value":"', c.revoked ? "Revoked" : "Valid", '"}]'
        );
        string memory json = string.concat(
            '{"name":"Certificate - ', c.studentName,
            '","description":"Certificate of completion for ', c.studentName, ", ", c.collegeName,
            '. Issued on MST Blockchain.","attributes":', attrs, "}"
        );
        return string.concat("data:application/json;base64,", Base64.encode(bytes(json)));
    }

    // ------------------------------------------------------------------ soulbound

    function _update(address to, uint256 tokenId, address auth) internal override returns (address) {
        address from = _ownerOf(tokenId);
        if (from != address(0) && to != address(0)) revert Soulbound();
        return super._update(to, tokenId, auth);
    }

    function approve(address, uint256) public pure override(ERC721) { revert Soulbound(); }
    function setApprovalForAll(address, bool) public pure override(ERC721) { revert Soulbound(); }

    function supportsInterface(bytes4 interfaceId) public view override(ERC721, AccessControl) returns (bool) {
        return super.supportsInterface(interfaceId);
    }
}
