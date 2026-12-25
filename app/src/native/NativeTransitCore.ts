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
  /** Newer than the installed city. */
  isUpdate: boolean;
};

export type PhoneLocation = { lat: number; lon: number; accuracy: number };

export type TripReadiness = {
  isAllowed: boolean;
  isPrecise: boolean;
  isLocationOn: boolean;
  canAlert: boolean;
};

export type RunningTrip = { course: string; update: string | null };

export interface Spec extends TurboModule {
  openCity(): Promise<OpenCity | null>;
  offerCity(): Promise<CityOffer>;
  downloadCity(): Promise<OpenCity>;
  cancelDownload(): void;
  serverAddress(): string;
  ask(question: string): Promise<string>;
  locate(): Promise<PhoneLocation>;
  readNote(name: string): string | null;
  writeNote(name: string, text: string | null): void;
  tripReadiness(): TripReadiness;
  startTrip(course: string): Promise<void>;
  endTrip(): void;
  currentTrip(): Promise<RunningTrip | null>;
  readonly onDownloadProgress: CodegenTypes.EventEmitter<number>;
  readonly onTripUpdate: CodegenTypes.EventEmitter<string>;
}

export default TurboModuleRegistry.get<Spec>('TransitCore');
