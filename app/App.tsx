import { useEffect } from 'react';
import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DownloadScreen } from './src/city/DownloadScreen';
import { cityState, startCity } from './src/city/cityState';
import { loadFavorites } from './src/favorites/favorites';
import { Shell } from './src/Shell';
import { useTheme } from './src/theme/theme';
import { Toast } from './src/ui/toast';
import { TextProvider } from './src/ui/useText';

export default function App() {
  const { scheme } = useTheme();
  const state = cityState.use();

  useEffect(() => {
    loadFavorites();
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
          <Shell city={state.city} />
        ) : (
          <DownloadScreen state={state} />
        )}
        <Toast />
      </TextProvider>
    </SafeAreaProvider>
  );
}
