import type { CodegenTypes, TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export type OpenCity = {
  manifest: string;
  mapPath: string;
  stopsPath: string;
};

export type CityOffer = {
  manifest: string;
  receivedBytes: number;
  isMetered: boolean;
};

export type PhoneLocation = { lat: number; lon: number; accuracy: number };

export interface Spec extends TurboModule {
  openCity(): Promise<OpenCity | null>;
  offerCity(): Promise<CityOffer>;
  downloadCity(): Promise<OpenCity>;
  cancelDownload(): void;
  ask(question: string): Promise<string>;
  locate(): Promise<PhoneLocation>;
  readNote(name: string): string | null;
  writeNote(name: string, text: string | null): void;
  readonly onDownloadProgress: CodegenTypes.EventEmitter<number>;
}

export default TurboModuleRegistry.get<Spec>('TransitCore');
