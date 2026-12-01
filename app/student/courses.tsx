import { Redirect } from 'expo-router';
import React from 'react';

export default function StudentCoursesRedirect() {
  return <Redirect href="/student/units" />;
}
