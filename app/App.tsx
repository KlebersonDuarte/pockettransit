import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useTheme } from './src/theme/theme';
import { WalkScreen } from './src/walk/WalkScreen';

export default function App() {
  const { scheme } = useTheme();
  return (
    <SafeAreaProvider>
      <StatusBar
        barStyle={scheme === 'dark' ? 'light-content' : 'dark-content'}
      />
      <WalkScreen />
    </SafeAreaProvider>
  );
}
