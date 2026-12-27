import { StrKey } from '@stellar/stellar-sdk/base';

/**
 * The project's own test account with a private pocket, so anyone can try a private payment
 * alone. Its address is in public/practice.json. Null hides the button.
 */
export async function practiceAddress(): Promise<string | null> {
  try {
    const answer = await fetch('/practice.json');
    const { address } = (await answer.json()) as { address?: unknown };
    return typeof address === 'string' && StrKey.isValidEd25519PublicKey(address) ? address : null;
  } catch {
    return null;
  }
}
