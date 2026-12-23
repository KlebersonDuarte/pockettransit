import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export interface Spec extends TurboModule {
  prepareBundledCity(): Promise<{ mapPath: string; bytes: number }>;
  walkingEstimate(
    fromLat: number,
    fromLon: number,
    toLat: number,
    toLon: number,
  ): Promise<{ meters: number; seconds: number }>;
}

export default TurboModuleRegistry.get<Spec>('TransitCore');
