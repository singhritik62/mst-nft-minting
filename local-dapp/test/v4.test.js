const assert = require("node:assert/strict");
const { ethers } = require("hardhat");

const DSCE = "Dayananda Sagar College of Engineering";
const URI = "data:application/json;base64,e30=";
let n = 0;
const h = () => ethers.keccak256(ethers.toUtf8Bytes("cert-" + n++));
const k = () => ethers.keccak256(ethers.toUtf8Bytes("student-" + n++));

// Matches require-strings and OZ v5 custom errors (decoded by ethers from the ABI).
async function reverts(p, expected) {
  try {
    const tx = await p;
    if (tx && tx.wait) await tx.wait();
  } catch (e) {
    const text = [e.shortMessage, e.message, e.reason, e.revert?.name].filter(Boolean).join(" | ");
    if (expected) assert.ok(text.includes(expected), `expected "${expected}", got: ${text}`);
    return;
  }
  assert.fail("expected revert" + (expected ? `: ${expected}` : ""));
}

describe("WorkshopCertificateNFTV4", () => {
  let c, admin, issuer, alice, bob, attacker;

  beforeEach(async () => {
    [admin, issuer, alice, bob, attacker] = await ethers.getSigners();
    c = await (await ethers.getContractFactory("WorkshopCertificateNFTV4")).deploy(admin.address, issuer.address);
    await c.registerCollege(DSCE);
  });

  const issue = (signer = issuer, to = alice.address, name = "Ananya Rao", col = 1, hash = h(), key = k()) =>
    c.connect(signer).issueCertificate(to, name, col, key, hash);

  describe("roles", () => {
    it("sets admin and issuer separately", async () => {
      assert.equal(await c.hasRole(await c.DEFAULT_ADMIN_ROLE(), admin.address), true);
      assert.equal(await c.hasRole(await c.ISSUER_ROLE(), issuer.address), true);
      assert.equal(await c.hasRole(await c.DEFAULT_ADMIN_ROLE(), issuer.address), false);
      assert.equal(await c.hasRole(await c.ISSUER_ROLE(), admin.address), false);
    });
    it("rejects zero admin", async () => {
      const F = await ethers.getContractFactory("WorkshopCertificateNFTV4");
      await reverts(F.deploy(ethers.ZeroAddress, issuer.address), "Admin required");
    });
    it("non-issuer cannot mint (no forged certificates)", async () => {
      await reverts(issue(attacker), "AccessControlUnauthorizedAccount");
      await reverts(issue(admin), "AccessControlUnauthorizedAccount");
      await reverts(issue(alice), "AccessControlUnauthorizedAccount");
    });
    it("issuer cannot register colleges, pause, or grant roles", async () => {
      await reverts(c.connect(issuer).registerCollege("Fake College"), "AccessControlUnauthorizedAccount");
      await reverts(c.connect(issuer).pause(), "AccessControlUnauthorizedAccount");
      await reverts(c.connect(issuer).grantRole(await c.ISSUER_ROLE(), attacker.address), "AccessControlUnauthorizedAccount");
      await reverts(c.connect(issuer).setCollegeActive(1, false), "AccessControlUnauthorizedAccount");
    });
    it("admin can remove a compromised issuer", async () => {
      await c.revokeRole(await c.ISSUER_ROLE(), issuer.address);
      await reverts(issue(), "AccessControlUnauthorizedAccount");
    });
  });

  describe("colleges", () => {
    it("assigns sequential unique IDs", async () => {
      await c.registerCollege("RV College of Engineering");
      assert.equal((await c.getCollege(1)).collegeId, "COL-0001");
      assert.equal((await c.getCollege(2)).collegeId, "COL-0002");
      assert.equal(await c.collegeCount(), 2n);
    });
    it("blocks near-duplicate names (case / spaces)", async () => {
      await reverts(c.registerCollege("  dayananda   SAGAR college of engineering "), "College exists");
      await reverts(c.registerCollege("DAYANANDA SAGAR COLLEGE OF ENGINEERING"), "College exists");
      assert.equal((await c.getCollegeByName("dayananda sagar  college of engineering")).collegeId, "COL-0001");
    });
    it("normalises correctly", async () => {
      assert.equal(await c.normalize("  A   B\tC  "), "a b c");
      assert.equal(await c.normalize("   "), "");
    });
    it("rejects empty / too long names", async () => {
      await reverts(c.registerCollege("    "), "Bad college name");
      await reverts(c.registerCollege("x".repeat(151)), "Bad college name");
    });
    it("non-admin cannot register", async () => {
      await reverts(c.connect(attacker).registerCollege("Squat College"), "AccessControlUnauthorizedAccount");
    });
    it("inactive college cannot receive certificates", async () => {
      await c.setCollegeActive(1, false);
      await reverts(issue(), "College inactive");
      await c.setCollegeActive(1, true);
      await issue();
    });
    it("unknown college rejected", async () => {
      await reverts(issue(issuer, alice.address, "X", 99), "Unknown college");
      await reverts(c.setCollegeActive(99, false), "No such college");
    });
  });

  describe("issuing", () => {
    it("mints with on-chain IDs and stores the record", async () => {
      const r = await (await issue()).wait();
      const ev = r.logs
        .map((l) => { try { return c.interface.parseLog(l); } catch { return null; } })
        .find((e) => e?.name === "CertificateMinted");
      assert.equal(ev.args.certificateId, "CERT-COL0001-000001");
      assert.equal((await c.getCertificate(1)).studentId, "STU-COL0001-000001");
      const cert = await c.getCertificate(1);
      assert.equal(cert.studentName, "Ananya Rao");
      assert.equal(cert.collegeId, "COL-0001");
      assert.equal(cert.collegeName, DSCE);
      assert.equal(cert.revoked, false);
      assert.equal(await c.ownerOf(1), alice.address);
      assert.equal(await c.tokenIdByCertificateId("CERT-COL0001-000001"), 1n);
      const meta = JSON.parse(Buffer.from((await c.tokenURI(1)).split(",")[1], "base64").toString());
      assert.equal(meta.name, "Certificate - Ananya Rao");
      const attr = Object.fromEntries(meta.attributes.map((a) => [a.trait_type, a.value]));
      assert.equal(attr["Certificate ID"], "CERT-COL0001-000001");
      assert.equal(attr["College ID"], "COL-0001");
      assert.equal(attr.College, DSCE);
      assert.equal(attr.Status, "Valid");
      assert.equal(await c.isValid(1), true);
    });
    it("student IDs count per college, certificate IDs globally", async () => {
      await c.registerCollege("RV College of Engineering");
      await issue();
      await issue(issuer, bob.address, "B", 2);
      await issue(issuer, bob.address, "C", 1);
      assert.equal((await c.getCertificate(2)).studentId, "STU-COL0002-000001");
      assert.equal((await c.getCertificate(2)).certificateId, "CERT-COL0002-000002");
      assert.equal((await c.getCertificate(3)).studentId, "STU-COL0001-000002");
      assert.equal(await c.totalMinted(), 3n);
    });
    it("allows the same student name twice (different people)", async () => {
      await issue(issuer, alice.address, "Ritik");
      await issue(issuer, bob.address, "Ritik");
      assert.equal(await c.totalMinted(), 2n);
    });
    it("idempotency: same request (data hash) cannot mint twice, and is looked up", async () => {
      const hash = h();
      await issue(issuer, alice.address, "A", 1, hash);
      await reverts(issue(issuer, bob.address, "B", 1, hash), "Duplicate request");
      await reverts(issue(issuer, bob.address, "B", 1, ethers.ZeroHash), "Bad data hash");
      assert.equal(await c.tokenIdByDataHash(hash), 1n);
    });
    it("one certificate per student key", async () => {
      const key = k();
      await issue(issuer, alice.address, "A", 1, h(), key);
      await reverts(issue(issuer, bob.address, "A again", 1, h(), key), "Already claimed");
      await reverts(issue(issuer, bob.address, "B", 1, h(), ethers.ZeroHash), "Student key required");
      assert.equal(await c.tokenIdByStudentKey(key), 1n);
      assert.equal((await c.getCertificate(1)).studentKey, key);
    });
    it("revoking frees the student key for a corrected re-issue", async () => {
      const key = k();
      await issue(issuer, alice.address, "Anaya Rao", 1, h(), key);
      await c.connect(issuer).revokeCertificate(1, "Name misspelt");
      assert.equal(await c.tokenIdByStudentKey(key), 0n);
      await issue(issuer, alice.address, "Ananya Rao", 1, h(), key);
      assert.equal(await c.tokenIdByStudentKey(key), 2n);
      assert.equal(await c.isValid(1), false);
      assert.equal(await c.isValid(2), true);
    });
    it("validates inputs", async () => {
      await reverts(issue(issuer, ethers.ZeroAddress), "Recipient required");
      await reverts(issue(issuer, alice.address, ""), "Bad student name");
      await reverts(issue(issuer, alice.address, "x".repeat(101)), "Bad student name");
      await reverts(issue(issuer, alice.address, 'Bad "quote"'), "Bad student name");
      await reverts(issue(issuer, alice.address, "Back" + String.fromCharCode(92) + "slash"), "Bad student name");
      await reverts(issue(issuer, alice.address, "Line" + String.fromCharCode(10) + "break"), "Bad student name");
      await reverts(c.registerCollege('Evil "College"'), "Bad college name");
    });
    it("mints to a contract without calling it (no reentrancy surface)", async () => {
      await issue(issuer, await c.getAddress());
      assert.equal(await c.ownerOf(1), await c.getAddress());
    });
  });

  describe("soulbound", () => {
    beforeEach(async () => { await issue(); });
    it("blocks transfers", async () => {
      await reverts(c.connect(alice).transferFrom(alice.address, bob.address, 1), "Soulbound");
      await reverts(
        c.connect(alice)["safeTransferFrom(address,address,uint256)"](alice.address, bob.address, 1),
        "Soulbound"
      );
      assert.equal(await c.ownerOf(1), alice.address);
    });
    it("blocks approvals", async () => {
      await reverts(c.connect(alice).approve(bob.address, 1), "Soulbound");
      await reverts(c.connect(alice).setApprovalForAll(bob.address, true), "Soulbound");
    });
  });

  describe("revocation", () => {
    beforeEach(async () => { await issue(); });
    it("issuer and admin can revoke; record kept with reason", async () => {
      await c.connect(issuer).revokeCertificate(1, "Issued in error");
      const cert = await c.getCertificate(1);
      assert.equal(cert.revoked, true);
      assert.equal(cert.revokeReason, "Issued in error");
      assert.equal(await c.isValid(1), false);
      await issue();
      await c.connect(admin).revokeCertificate(2, "Fraud");
      assert.equal(await c.isValid(2), false);
    });
    it("cannot revoke twice / unknown token / by outsider or holder", async () => {
      await c.connect(issuer).revokeCertificate(1, "x");
      await reverts(c.connect(issuer).revokeCertificate(1, "x"), "Already revoked");
      await reverts(c.connect(issuer).revokeCertificate(42, "x"), "No such token");
      await issue();
      await reverts(c.connect(attacker).revokeCertificate(2, "x"), "Not allowed");
      await reverts(c.connect(alice).revokeCertificate(2, "x"), "Not allowed");
    });
    it("isValid is false for a non-existent token", async () => {
      assert.equal(await c.isValid(999), false);
    });
  });

  describe("token URI & lookups (v4)", () => {
    beforeEach(async () => { await issue(); });
    it("metadata reflects revocation", async () => {
      await c.connect(issuer).revokeCertificate(1, "x");
      const meta = JSON.parse(Buffer.from((await c.tokenURI(1)).split(",")[1], "base64").toString());
      assert.equal(meta.attributes.find((a) => a.trait_type === "Status").value, "Revoked");
    });
    it("tokenURI of missing token reverts", async () => {
      await reverts(c.tokenURI(99), "No such token");
    });
    it("college fields are read by reference", async () => {
      const cert = await c.getCertificate(1);
      assert.equal(cert.collegeId, "COL-0001");
      assert.equal(cert.collegeName, DSCE);
    });
    it("tokenIdByCertificateId parses and verifies exactly", async () => {
      assert.equal(await c.tokenIdByCertificateId("CERT-COL0001-000001"), 1n);
      for (const bad of ["CERT-COL0002-000001", "CERT-COL0001-000002", "CERT-COL0001-1", "XERT-COL0001-000001",
                         "CERT-COL0001-", "000001", "", "CERT-COL0001-0000001", "CERT-COL0001-99999999999999999999"]) {
        assert.equal(await c.tokenIdByCertificateId(bad), 0n, bad);
      }
    });
  });

  describe("daily cap", () => {
    it("defaults to 500 and blocks issuing past the cap until the next UTC day", async () => {
      assert.equal(await c.dailyCap(), 500n);
      await c.setDailyCap(2);
      await issue(); await issue();
      assert.equal(await c.issuedToday(), 2n);
      await reverts(issue(), "Daily cap reached");
      await ethers.provider.send("evm_increaseTime", [86400]);
      await ethers.provider.send("evm_mine", []);
      assert.equal(await c.issuedToday(), 0n);
      await issue();
    });
    it("cap 0 stops issuing; only admin can change it", async () => {
      await c.setDailyCap(0);
      await reverts(issue(), "Daily cap reached");
      await reverts(c.connect(issuer).setDailyCap(9999), "AccessControlUnauthorizedAccount");
    });
  });

  describe("pause", () => {
    it("admin pause stops issuing, unpause resumes", async () => {
      await c.pause();
      await reverts(issue(), "EnforcedPause");
      await c.unpause();
      await issue();
      assert.equal(await c.totalMinted(), 1n);
    });
  });

  describe("interfaces & views", () => {
    it("supports ERC721, metadata and AccessControl", async () => {
      assert.equal(await c.supportsInterface("0x80ac58cd"), true); // ERC721
      assert.equal(await c.supportsInterface("0x5b5e139f"), true); // ERC721Metadata
      assert.equal(await c.supportsInterface("0x7965db0b"), true); // AccessControl
    });
    it("getCertificate on missing token reverts", async () => {
      await reverts(c.getCertificate(1), "No such token");
    });
  });
});
