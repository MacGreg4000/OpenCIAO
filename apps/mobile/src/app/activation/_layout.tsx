import { Stack } from 'expo-router';
import { useTheme } from '../../lib/theme';

export default function LayoutActivation() {
  const t = useTheme();
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.fond } }} />;
}
