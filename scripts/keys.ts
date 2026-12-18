/**
 * Generates one CKB testnet key per role and writes it where fnn expects it
 * (<node dir>/ckb/key). Prints only the CKB testnet addresses.
 * Existing keys are never overwritten.
 */
import { ccc } from '@ckb-ccc/core';
import { randomBytes } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROLES, NODE_ROLES, dataDir } from './roles.js';

const client = new ccc.ClientPublicTestnet();

export async function addressOf(role: string): Promise<string> {
  const key = readFileSync(keyPath(role), 'utf8').trim();
  const signer = new ccc.SignerCkbPrivateKey(client, `0x${key}`);
  const addr = await signer.getRecommendedAddressObj();
  return addr.toString();
}

/** Plaintext key, kept outside the node dir because fnn encrypts its own copy on first start. */
export function keyPath(role: string): string {
  return NODE_ROLES.includes(role as never) ? join(dataDir, 'keys', `${role}.key`) : join(dataDir, 'wallets', role, 'key');
}

/** Copy a node's key into <node>/ckb/key before the node's first start. */
export function installNodeKey(role: string): void {
  const dst = join(dataDir, 'nodes', role, 'ckb', 'key');
  if (existsSync(dst)) return;
  mkdirSync(join(dst, '..'), { recursive: true });
  copyFileSync(keyPath(role), dst);
  chmodSync(dst, 0o600);
}

async function main() {
  const out: Record<string, string> = {};
  for (const role of ROLES) {
    const p = keyPath(role);
    if (!existsSync(p)) {
      mkdirSync(join(p, '..'), { recursive: true });
      writeFileSync(p, randomBytes(32).toString('hex'), { mode: 0o600 });
    }
    if (NODE_ROLES.includes(role as never)) installNodeKey(role);
    out[role] = await addressOf(role);
  }
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(join(dataDir, 'addresses.json'), JSON.stringify(out, null, 2));
  for (const [role, addr] of Object.entries(out)) console.log(role.padEnd(14), addr);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
