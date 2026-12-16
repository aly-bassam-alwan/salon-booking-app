// Jest environment for src/__tests__/*.integration.test.ts: the jest-expo
// preset replaces `fetch` with React Native's mock, so this stashes Node's
// real fetch where the integration test can hand it to supabase-js.
const { TestEnvironment } = require('jest-environment-node');

class IntegrationEnvironment extends TestEnvironment {
  constructor(config, context) {
    super(config, context);
    this.global.__nodeFetch = globalThis.fetch.bind(globalThis);
  }
}

module.exports = IntegrationEnvironment;
