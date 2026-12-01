import { useAuth } from '@/context/AuthContext';
import { Redirect } from 'expo-router';

export default function StudentIndexRoute() {
  const { user, role, loading } = useAuth();

  if (loading) return null;
  return <Redirect href={user && role === 'student' ? '/student/dashboard' : '/welcome'} />;
}
