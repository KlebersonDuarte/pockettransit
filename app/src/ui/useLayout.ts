import { useWindowDimensions } from 'react-native';

export function useLayout() {
  const { width, height, fontScale } = useWindowDimensions();
  return {
    isSideBySide: width > height && width >= 560,
    width,
    height,
    fontScale,
  };
}
