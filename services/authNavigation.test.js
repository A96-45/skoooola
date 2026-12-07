/* global describe, it, expect */

const { getPostSignInRoutes } = require('./authNavigation');

describe('post-sign-in navigation', () => {
  it('shows the welcome transition after a student activates an account', () => {
    expect(getPostSignInRoutes('student', true)).toEqual({
      initialRoute: '/auth/welcome',
      dashboardRoute: '/student/dashboard',
    });
  });

  it('shows the welcome transition after a lecturer activates an account', () => {
    expect(getPostSignInRoutes('lecturer', true)).toEqual({
      initialRoute: '/auth/welcome',
      dashboardRoute: '/lecturer/dashboard',
    });
  });

  it('sends existing accounts straight to the matching dashboard', () => {
    expect(getPostSignInRoutes('student', false)).toEqual({
      initialRoute: '/student/dashboard',
      dashboardRoute: '/student/dashboard',
    });
    expect(getPostSignInRoutes('lecturer', false)).toEqual({
      initialRoute: '/lecturer/dashboard',
      dashboardRoute: '/lecturer/dashboard',
    });
  });
});
