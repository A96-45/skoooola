/* global describe, it, expect */

const {
  getAuthErrorDetails,
  runAuthStage,
} = require('./authDiagnostics');

describe('auth diagnostics', () => {
  it('redacts private values from logged error details', () => {
    const details = getAuthErrorDetails(
      new Error('Failure for person@example.com at https://example.com/callback?code=secret'),
    );

    expect(details.errorMessage).not.toContain('person@example.com');
    expect(details.errorMessage).not.toContain('https://example.com');
    expect(details.errorMessage).toContain('[redacted-email]');
    expect(details.errorMessage).toContain('[redacted-url]');
  });

  it('rejects a stalled stage with a bounded timeout error', async () => {
    await expect(
      runAuthStage('test-trace', 'role_rpc', () => new Promise(() => {}), 5),
    ).rejects.toMatchObject({
      name: 'AuthStageTimeoutError',
      message: 'Sign-in stage "role_rpc" timed out after 1 seconds.',
    });
  });
});
