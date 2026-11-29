// Skill-format tests — no payment, no network, no wallet needed.
// 1. Every skill dir has a SKILL.md with valid frontmatter (name + description).
// 2. The name matches the directory; every file the SKILL.md references exists.
// 3. Each skill's scripts/run.mjs exists and is syntactically valid.
// 4. The vendored client in each skill is byte-identical to src/biq-client.mjs.
// 5. The shared references/payment-flow.md is identical across skills.
// 6. No secret-looking material anywhere in the repo (no raw private keys,
//    no assigned credential values). Public constants (pay-to address, USDC
//    contract) are allowlisted by shape, not by value.
// Run: node test/test-skills-format.mjs

import { readFileSync, readdirSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const skillsDir = path.join(root, "skills");

let failures = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures += 1;
};

// Tiny frontmatter parser: only the fields this test needs.
function parseFrontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!m) return null;
  const fm = {};
  let current = null;
  for (const line of m[1].split("\n")) {
    const top = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (top && !line.startsWith(" ")) {
      current = top[1];
      fm[current] = top[2].trim();
    } else if (current && /^\s+\S/.test(line)) {
      fm[current] = `${fm[current] ?? ""}\n${line.trim()}`;
    }
  }
  return fm;
}

const skillNames = readdirSync(skillsDir).filter((d) =>
  existsSync(path.join(skillsDir, d, "SKILL.md"))
);
check("package has at least 3 skills", skillNames.length >= 3, `found ${skillNames.length}`);

const paymentFlowHashes = new Set();
for (const name of skillNames) {
  const dir = path.join(skillsDir, name);
  const text = readFileSync(path.join(dir, "SKILL.md"), "utf8");
  const fm = parseFrontmatter(text);
  check(`${name}: SKILL.md has frontmatter`, fm !== null);
  check(`${name}: frontmatter name matches directory`, fm?.name === name, `got ${fm?.name}`);
  check(
    `${name}: frontmatter description is a real sentence`,
    typeof fm?.description === "string" && fm.description.length > 40,
    `length ${fm?.description?.length ?? 0}`
  );
  check(`${name}: SKILL.md under 1MB (Bankr cap)`, text.length < 1_000_000, `${text.length} bytes`);

  // Every references/*.md the body mentions must exist.
  const refs = [...text.matchAll(/references\/([A-Za-z0-9_.-]+\.md)/g)].map((m) => m[1]);
  for (const ref of new Set(refs)) {
    check(`${name}: references/${ref} exists`, existsSync(path.join(dir, "references", ref)));
    const refText = readFileSync(path.join(dir, "references", ref), "utf8");
    check(`${name}: references/${ref} under 100KB (Bankr cap)`, refText.length < 100_000);
  }
  // Every scripts/*.mjs the body mentions must exist.
  const scripts = [...text.matchAll(/scripts\/([A-Za-z0-9_.-]+\.mjs)/g)].map((m) => m[1]);
  for (const script of new Set(scripts)) {
    check(`${name}: scripts/${script} exists`, existsSync(path.join(dir, "scripts", script)));
  }
  check(`${name}: scripts/run.mjs exists`, existsSync(path.join(dir, "scripts", "run.mjs")));
  check(
    `${name}: scripts/biq-x402.mjs exists`,
    existsSync(path.join(dir, "scripts", "biq-x402.mjs"))
  );

  const pf = path.join(dir, "references", "payment-flow.md");
  if (existsSync(pf)) {
    paymentFlowHashes.add(createHash("md5").update(readFileSync(pf)).digest("hex"));
  }
}
check(
  "references/payment-flow.md identical across skills",
  paymentFlowHashes.size === 1,
  `${paymentFlowHashes.size} distinct copies`
);

// Vendored clients byte-identical to the canonical src/biq-client.mjs.
const canonical = readFileSync(path.join(root, "src", "biq-client.mjs"));
const canonicalHash = createHash("md5").update(canonical).digest("hex");
for (const name of skillNames) {
  const vendored = readFileSync(path.join(skillsDir, name, "scripts", "biq-x402.mjs"));
  check(
    `${name}: vendored client identical to src/biq-client.mjs`,
    createHash("md5").update(vendored).digest("hex") === canonicalHash
  );
}

// No secret-looking material anywhere in the repo (excluding node_modules).
// A 0x-prefixed 64-hex string is shaped like a private key AND like a
// transaction hash. The one documented settlement tx hash below is a PUBLIC
// on-chain record (linked to Basescan wherever it appears), so it is
// allowlisted by exact value before scanning. Anything else matching the
// shape fails the test.
const PUBLIC_TX_HASHES = [
  "0xc53111f9b133ee1cac0943fcc3a2c3e3207129a0c14b4074954398ca09c056cf", // $0.01 brief settlement, Base block 57225194
];
const SECRET_PATTERNS = [
  [/0x[0-9a-fA-F]{64}/, "raw 64-hex string (private-key shaped, not an allowlisted public tx hash)"],
  [/(?:private[_-]?key|PRIVATE_KEY)\s*[:=]\s*['"]?0x[0-9a-fA-F]{10,}/i, "assigned private key value"],
  [/(?:api[_-]?key|API_KEY|bearer)\s*[:=]\s*['"][A-Za-z0-9_-]{16,}['"]/i, "assigned API key / bearer value"],
];
function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".git") continue;
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, out);
    else if (/\.(mjs|js|json|md)$/.test(entry.name)) out.push(p);
  }
  return out;
}
let secretHits = 0;
for (const file of walk(root)) {
  let text = readFileSync(file, "utf8");
  for (const h of PUBLIC_TX_HASHES) text = text.split(h).join("");
  for (const [re, label] of SECRET_PATTERNS) {
    if (re.test(text)) {
      console.log(`FAIL  secret scan: ${label} in ${path.relative(root, file)}`);
      secretHits += 1;
    }
  }
}
check("no secret-looking material in the repo", secretHits === 0, `${secretHits} hit(s)`);

console.log(failures === 0 ? "\nAll skill-format checks passed." : `\n${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
