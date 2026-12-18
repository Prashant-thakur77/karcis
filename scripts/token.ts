/**
 * tIDR: a self-issued xUDT test token named after the rupiah. 0 decimals, so
 * 1 base unit = Rp1. It is NOT rupiah; it is a testnet stand-in (mocked).
 */
import { ccc } from '@ckb-ccc/core';
import { readFileSync } from 'node:fs';
import { keyPath } from './keys.js';

export const client = new ccc.ClientPublicTestnet();

/** xUDT on CKB testnet (from ccc's known scripts). */
export const XUDT = {
  code_hash: '0x25c29dc317811a6f6f3985a7a9ebc4838bd388d19d0feeecf0bcd60f6c0975bb',
  hash_type: 'type' as const,
  type_id_args: '0x44ec8b96663e06cc94c8c468a4d46d7d9af69eaf418f6390c9f11bb763dda0ae',
};

export function signerFor(role: string) {
  const key = readFileSync(keyPath(role), 'utf8').trim();
  return new ccc.SignerCkbPrivateKey(client, `0x${key}`);
}

/** xUDT args = owner lock hash (owner mode). */
export async function tidrTypeScript() {
  const issuer = signerFor('token-issuer');
  const { script: lock } = await issuer.getRecommendedAddressObj();
  return ccc.Script.from({ codeHash: XUDT.code_hash, hashType: XUDT.hash_type, args: lock.hash() });
}

/** The same script in fnn's JSON shape. */
export async function tidrScriptJson() {
  const s = await tidrTypeScript();
  return { code_hash: s.codeHash, hash_type: s.hashType as 'type', args: s.args };
}
