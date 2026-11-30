// SPDX-License-Identifier: MIT
// Upgraded certificate contract (v2).
// - Solidity 0.8.20, EVM "paris", OpenZeppelin v4.9.6 (written for the pre-Osaka MST chain: no MCOPY)
// - Colleges are registered on-chain and get a unique College ID (COL-0001, COL-0002, ...)
// - Every certificate gets a unique Student ID (STU-COL0001-000001) and
//   Certificate ID (CERT-COL0001-000001) generated on-chain.
// - Interface also matches the existing frontend: mintCertificate / getCertificate /
//   tokenIdByCertificateId / totalMinted / hasMinted.
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/Strings.sol";

contract WorkshopCertificateNFT is ERC721URIStorage, Ownable {
    using Strings for uint256;

    struct College {
        uint256 number;
        string collegeId;
        string name;
        uint256 studentCount;
    }

    struct Certificate {
        string certificateId;
        string studentId;
        string studentName;
        string collegeId;
        string collegeName;
        string eventId;
        bytes32 dataHash;
        uint256 issueDate;
        address mintedTo;
    }

    uint256 private _tokenIdCounter;
    uint256 public collegeCount;

    mapping(bytes32 => uint256) public collegeNumberByNameHash; // keccak(name) => number (0 = none)
    mapping(uint256 => College) public colleges;               // number => College
    mapping(uint256 => Certificate) private _certs;            // tokenId => Certificate
    mapping(string => uint256) public tokenIdByCertificateId;
    mapping(string => mapping(address => bool)) public hasMinted; // eventId => wallet => minted

    event CollegeRegistered(uint256 indexed number, string collegeId, string name);
    event CertificateMinted(
        uint256 indexed tokenId,
        address indexed recipient,
        string certificateId,
        string studentId,
        string studentName,
        string collegeId,
        string collegeName
    );

    constructor() ERC721("Workshop Certificate", "WCCERT") {}

    // ---------- colleges ----------

    function _pad(uint256 v, uint256 width) internal pure returns (string memory) {
        bytes memory s = bytes(v.toString());
        if (s.length >= width) return string(s);
        bytes memory out = new bytes(width);
        uint256 zeros = width - s.length;
        for (uint256 i = 0; i < width; i++) out[i] = i < zeros ? bytes1("0") : s[i - zeros];
        return string(out);
    }

    function _getOrRegisterCollege(string calldata name) internal returns (uint256 number) {
        bytes32 key = keccak256(bytes(name));
        number = collegeNumberByNameHash[key];
        if (number == 0) {
            number = ++collegeCount;
            collegeNumberByNameHash[key] = number;
            string memory cid = string.concat("COL-", _pad(number, 4));
            colleges[number] = College(number, cid, name, 0);
            emit CollegeRegistered(number, cid, name);
        }
    }

    function registerCollege(string calldata name) external returns (string memory) {
        require(bytes(name).length > 0, "College name required");
        return colleges[_getOrRegisterCollege(name)].collegeId;
    }

    function getCollegeByName(string calldata name) external view returns (College memory) {
        return colleges[collegeNumberByNameHash[keccak256(bytes(name))]];
    }

    // ---------- minting ----------

    /// Mints a certificate to msg.sender. One certificate per wallet per event.
    function mintCertificate(
        string calldata studentName,
        string calldata collegeName,
        string calldata eventId,
        bytes32 dataHash,
        string calldata tokenURI_
    ) external returns (uint256 tokenId) {
        return _mintFor(msg.sender, studentName, collegeName, eventId, dataHash, tokenURI_, true);
    }

    /// Issuer (owner) mints for any student — no per-wallet limit, so one admin
    /// wallet can issue certificates for many students.
    function issueCertificate(
        address to,
        string calldata studentName,
        string calldata collegeName,
        string calldata eventId,
        bytes32 dataHash,
        string calldata tokenURI_
    ) external onlyOwner returns (uint256 tokenId) {
        return _mintFor(to, studentName, collegeName, eventId, dataHash, tokenURI_, false);
    }

    function _mintFor(
        address to,
        string calldata studentName,
        string calldata collegeName,
        string calldata eventId,
        bytes32 dataHash,
        string calldata tokenURI_,
        bool enforceOnePerWallet
    ) internal returns (uint256 tokenId) {
        require(bytes(studentName).length > 0, "Student name required");
        require(bytes(collegeName).length > 0, "College name required");
        require(bytes(eventId).length > 0, "Event required");
        if (enforceOnePerWallet) {
            require(!hasMinted[eventId][to], "Already minted for event");
            hasMinted[eventId][to] = true;
        }

        uint256 cNum = _getOrRegisterCollege(collegeName);
        College storage col = colleges[cNum];
        col.studentCount += 1;

        tokenId = ++_tokenIdCounter;
        string memory colTag = string.concat("COL", _pad(cNum, 4));
        string memory studentId = string.concat("STU-", colTag, "-", _pad(col.studentCount, 6));
        string memory certId = string.concat("CERT-", colTag, "-", _pad(tokenId, 6));

        _safeMint(to, tokenId);
        _setTokenURI(tokenId, tokenURI_);

        _certs[tokenId] = Certificate(
            certId, studentId, studentName, col.collegeId, col.name,
            eventId, dataHash, block.timestamp, to
        );
        tokenIdByCertificateId[certId] = tokenId;

        emit CertificateMinted(tokenId, to, certId, studentId, studentName, col.collegeId, col.name);
    }

    /// Updates tokenURI after mint (lets the frontend embed the final on-chain IDs in the artwork).
    function setTokenURI(uint256 tokenId, string calldata uri) external {
        require(msg.sender == owner() || msg.sender == _certs[tokenId].mintedTo, "Not allowed");
        _setTokenURI(tokenId, uri);
    }

    // ---------- views ----------

    function getCertificate(uint256 tokenId) external view returns (Certificate memory) {
        require(_exists(tokenId), "No such token");
        return _certs[tokenId];
    }

    function totalMinted() external view returns (uint256) {
        return _tokenIdCounter;
    }

    function totalSupply() external view returns (uint256) {
        return _tokenIdCounter;
    }
}
