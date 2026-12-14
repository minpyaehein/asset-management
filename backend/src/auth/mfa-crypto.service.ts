import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

/** Cryptographic primitives only. This service does not authorize login. */
@Injectable()
export class MfaCryptoService {
  private key(): Buffer {
    const value = process.env.MFA_ENCRYPTION_KEY;
    if (!value || !/^[0-9a-fA-F]{64}$/.test(value)) {
      throw new InternalServerErrorException('MFA encryption key is not configured.');
    }
    return Buffer.from(value, 'hex');
  }

  generateSecret(): string { return this.base32(randomBytes(20)); }

  encrypt(secret: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key(), iv);
    const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
    return [iv, cipher.getAuthTag(), ciphertext].map(x => x.toString('base64url')).join('.');
  }

  decrypt(encoded: string): string {
    const parts = encoded.split('.');
    if (parts.length !== 3) throw new Error('Invalid encrypted secret.');
    const [iv, tag, ciphertext] = parts.map(x => Buffer.from(x, 'base64url'));
    const decipher = createDecipheriv('aes-256-gcm', this.key(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  }

  uri(username: string, secret: string): string {
    const label = encodeURIComponent(`Asset Management:${username}`);
    return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent('Asset Management')}&algorithm=SHA1&digits=6&period=30`;
  }

  verify(secret: string, token: string, lastUsedStep: number | null): number | null {
    if (!/^\d{6}$/.test(token)) return null;
    const step = Math.floor(Date.now() / 30_000);
    const secretBytes = this.fromBase32(secret);
    for (const offset of [-1, 0, 1]) {
      const candidate = step + offset;
      if (lastUsedStep !== null && candidate <= lastUsedStep) continue;
      const counter = Buffer.alloc(8);
      counter.writeBigUInt64BE(BigInt(candidate));
      const hmac = createHmac('sha1', secretBytes).update(counter).digest();
      const index = hmac[hmac.length - 1] & 15;
      const value = (hmac.readUInt32BE(index) & 0x7fffffff) % 1_000_000;
      const expected = Buffer.from(String(value).padStart(6, '0'));
      if (timingSafeEqual(expected, Buffer.from(token))) return candidate;
    }
    return null;
  }

  generateRecoveryCodes(): string[] {
    return Array.from({ length: 10 }, () => {
      const hex = randomBytes(8).toString('hex').toUpperCase();
      return `${hex.slice(0, 8)}-${hex.slice(8)}`;
    });
  }

  hashRecoveryCode(code: string): string {
    const normalized = code.replace(/-/g, '').toUpperCase();
    const salt = randomBytes(16);
    const digest = scryptSync(normalized, salt, 32);
    return `${salt.toString('hex')}:${digest.toString('hex')}`;
  }

  verifyRecoveryCode(code: string, encoded: string): boolean {
    const [salt, digest] = encoded.split(':');
    if (!salt || !digest || !/^[0-9a-f]{64}$/.test(digest)) return false;
    const candidate = scryptSync(code.replace(/-/g, '').toUpperCase(), Buffer.from(salt, 'hex'), 32);
    return timingSafeEqual(candidate, Buffer.from(digest, 'hex'));
  }

  private base32(bytes: Buffer): string {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    let bits = 0, buffer = 0, result = '';
    for (const byte of bytes) {
      buffer = (buffer << 8) | byte; bits += 8;
      while (bits >= 5) { bits -= 5; result += alphabet[(buffer >>> bits) & 31]; }
    }
    if (bits) result += alphabet[(buffer << (5 - bits)) & 31];
    return result;
  }

  private fromBase32(input: string): Buffer {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    let bits = 0, buffer = 0;
    const output: number[] = [];
    for (const char of input.toUpperCase().replace(/=+$/, '')) {
      const digit = alphabet.indexOf(char);
      if (digit < 0) throw new Error('Invalid TOTP secret.');
      buffer = (buffer << 5) | digit; bits += 5;
      if (bits >= 8) { bits -= 8; output.push((buffer >>> bits) & 255); }
    }
    return Buffer.from(output);
  }
}
