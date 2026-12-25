// Tests for the web app's plain logic (no browser). They run on the copy of
// vitest the API already installs, so the website needs no new dependency.
export default { test: { include: ['tests/**/*.test.ts'], environment: 'node', globals: true } }
