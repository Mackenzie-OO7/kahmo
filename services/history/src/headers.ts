/** What the page may load. Everything comes from our own address except Stellar's and Circle's test servers. */
const POLICY = [
  "default-src 'none'",
  // The private payment library is WebAssembly. No inline scripts and no eval.
  "script-src 'self' 'wasm-unsafe-eval'",
  // The library starts its proof threads from blob addresses of its own script.
  "worker-src 'self' blob:",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "manifest-src 'self'",
  "connect-src 'self' https://horizon-testnet.stellar.org https://soroban-testnet.stellar.org https://friendbot.stellar.org https://iris-api-sandbox.circle.com",
  "form-action 'none'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
].join('; ');

export const HEADERS: Readonly<Record<string, string>> = {
  'content-security-policy': POLICY,
  // These two let proofs use every core of the device.
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-embedder-policy': 'require-corp',
  'cross-origin-resource-policy': 'same-origin',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'permissions-policy':
    'camera=(), microphone=(), geolocation=(), payment=(), usb=(), publickey-credentials-get=(self), publickey-credentials-create=(self)',
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
};
