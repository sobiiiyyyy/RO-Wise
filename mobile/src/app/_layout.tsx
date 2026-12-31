import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { Inter_800ExtraBold } from '@expo-google-fonts/inter/800ExtraBold';
import { Provider } from 'react-redux';
import { Spinner } from '@/components/ui/Feedback';
import { restoreSession } from '@/features/auth/authSlice';
import { useCurrentUser, useSessionStatus } from '@/features/auth/hooks';
import { store } from '@/store';

void store.dispatch(restoreSession());

function Navigation() {
  const user = useCurrentUser();
  const status = useSessionStatus();
  const [fontsReady, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
  });
  if (status === 'restoring' || (!fontsReady && !fontError))
    return <Spinner label="Opening RO-Wise…" />;

  const ready = !!user && !user.mustChangePassword;
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={ready}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="plant/[id]" />
        <Stack.Screen name="reading/[id]" />
        <Stack.Screen name="profile" />
        <Stack.Protected guard={!!user?.permissions.includes('chemical:read')}>
          <Stack.Screen name="chemicals" />
        </Stack.Protected>
        <Stack.Protected guard={!!user?.permissions.includes('reading:create')}>
          <Stack.Screen name="reading/new" />
        </Stack.Protected>
        <Stack.Protected guard={!!user?.permissions.includes('calculation:run')}>
          <Stack.Screen name="converter" />
        </Stack.Protected>
        <Stack.Protected guard={!!user?.permissions.includes('user:manage')}>
          <Stack.Screen name="staff" />
        </Stack.Protected>
      </Stack.Protected>
      <Stack.Protected guard={!!user}>
        <Stack.Screen name="change-password" />
      </Stack.Protected>
      <Stack.Protected guard={!user}>
        <Stack.Screen name="login" />
        <Stack.Screen name="forgot-password" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <Provider store={store}>
      <StatusBar style="auto" />
      <Navigation />
    </Provider>
  );
}
