import { Socket } from 'phoenix';
import type { Point } from '../core/answers';

const FIRST_WAIT_MILLIS = 2_000;
const LONGEST_WAIT_MILLIS = 60_000;

export type LiveVehicle = Point & {
  vehicle: string;
  trip: string;
  /** Second of the server. */
  at: number;
};

export type LiveMessage = {
  vehicles: LiveVehicle[];
  removed?: string[];
  now: number;
};

/** Random, so that all phones do not return together to a server that restarted. */
export function growingWait(tries: number): number {
  const longest = Math.min(
    LONGEST_WAIT_MILLIS,
    FIRST_WAIT_MILLIS * 2 ** (tries - 1),
  );
  return longest * (0.5 + Math.random() / 2);
}

type Listener = (line: string, message: LiveMessage, isWhole: boolean) => void;

export function watchLines(
  server: string,
  city: string,
  lines: string[],
  listener: Listener,
): () => void {
  const socket = new Socket(`${server.replace(/^http/, 'ws')}/live`, {
    reconnectAfterMs: growingWait,
    rejoinAfterMs: growingWait,
  });
  socket.connect();
  for (const line of lines) {
    const channel = socket.channel(`line:${city}:${line}`);
    channel.on('snapshot', message => listener(line, message, true));
    channel.on('changes', message => listener(line, message, false));
    channel.join().receive('error', () => channel.leave());
  }
  return () => socket.disconnect();
}
