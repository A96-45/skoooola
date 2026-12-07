export type AuthRole = 'student' | 'lecturer';

type DashboardRoute = '/student/dashboard' | '/lecturer/dashboard';
type InitialRoute = '/auth/welcome' | DashboardRoute;

export function getPostSignInRoutes(
  role: AuthRole,
  isNewlyActivated: boolean,
): { initialRoute: InitialRoute; dashboardRoute: DashboardRoute } {
  const dashboardRoute: DashboardRoute =
    role === 'student' ? '/student/dashboard' : '/lecturer/dashboard';

  return {
    initialRoute: isNewlyActivated ? '/auth/welcome' : dashboardRoute,
    dashboardRoute,
  };
}
