import { useEffect } from 'react';
import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DownloadScreen } from './src/city/DownloadScreen';
import { startCity } from './src/city/cities';
import { cityState } from './src/city/cityState';
import { Shell } from './src/Shell';
import { useTheme } from './src/theme/theme';
import { Toast } from './src/ui/toast';
import { TextProvider } from './src/ui/useText';

export default function App() {
  const { scheme } = useTheme();
  const state = cityState.use();

  useEffect(() => {
    startCity();
  }, []);

  return (
    <SafeAreaProvider>
      <TextProvider>
        <StatusBar
          barStyle={
            scheme === 'dark' || state.status !== 'ready'
              ? 'light-content'
              : 'dark-content'
          }
        />
        {state.status === 'ready' ? (
          <Shell key={state.city.manifest.city} city={state.city} />
        ) : (
          <DownloadScreen state={state} />
        )}
        <Toast />
      </TextProvider>
    </SafeAreaProvider>
  );
}
