import crypto from 'crypto';

export const MIN_PASSWORD_LENGTH = 4;
export const MAX_PASSWORD_LENGTH = 128;

function scrypt(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    crypto.scrypt(password, salt, 32, (err, key) =>
      err ? reject(err) : resolve(key),
    ),
  );
}

export function isValidPassword(p: unknown): p is string {
  return (
    typeof p === 'string' &&
    p.length >= MIN_PASSWORD_LENGTH &&
    p.length <= MAX_PASSWORD_LENGTH
  );
}

/** Salted scrypt hash. Asynchronous so guesses never block the event loop. */
export async function hashPassword(
  password: string,
): Promise<{ hash: string; salt: string }> {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt);
  return { hash: key.toString('hex'), salt: salt.toString('hex') };
}

export async function verifyPassword(
  password: unknown,
  hash: string,
  salt: string,
): Promise<boolean> {
  if (!isValidPassword(password)) return false;
  const key = await scrypt(password, Buffer.from(salt, 'hex'));
  const expected = Buffer.from(hash, 'hex');
  return key.length === expected.length && crypto.timingSafeEqual(key, expected);
}

/** Admin tokens are stored hashed too, so the database holds no secrets. */
export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}
