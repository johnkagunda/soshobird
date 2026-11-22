import { Redirect } from 'expo-router';

/**
 * Root entry point.
 * Both authenticated and unauthenticated users land on the home feed.
 * The (auth) and (protected) layouts handle per-screen access control.
 */
export default function Index() {
  return <Redirect href="/(protected)/(tabs)/(home)" />;
}
