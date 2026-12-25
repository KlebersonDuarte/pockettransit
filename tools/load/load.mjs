// Simulates phones that watch live buses, against an invented source.
// Usage: node tools/load/load.mjs [phones] [seconds]
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';

const phones = Number(process.argv[2] ?? 500);
const seconds = Number(process.argv[3] ?? 95);
const CITY = 'belo-horizonte';
const PORT = 4081;
const NAME = 'pockettransit-load';
const LINES = Array.from({ length: 300 }, (_, index) => `L${index}`);
const BUSES_BY_LINE = 5;
const LINES_BY_PHONE = 4;

const docker = (...parts) => execFileSync('docker', parts, { encoding: 'utf8' }).trim();
const memory = () => docker('stats', '--no-stream', '--format', '{{.MemUsage}}', NAME).split(' /')[0];
const percentile = (values, part) =>
  [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * part))];
const summary = values =>
  values.length
    ? `half ${percentile(values, 0.5)} ms, 95% ${percentile(values, 0.95)} ms, slowest ${Math.max(...values)} ms`
    : 'nothing';

function varint(value) {
  const bytes = [];
  for (let rest = value; ; rest = Math.floor(rest / 128)) {
    if (rest < 128) return Buffer.from([...bytes, rest]);
    bytes.push((rest % 128) | 128);
  }
}
const number = (field, value) => Buffer.concat([varint(field * 8), varint(value)]);
const part = (field, content) => {
  const bytes = Buffer.from(content);
  return Buffer.concat([varint(field * 8 + 2), varint(bytes.length), bytes]);
};
const decimal = (field, value) => {
  const bytes = Buffer.alloc(4);
  bytes.writeFloatLE(value);
  return Buffer.concat([varint(field * 8 + 5), bytes]);
};

const source = { requests: [], buses: new Map() };
function newReading() {
  const at = Math.floor(Date.now() / 1000);
  source.requests.push(Date.now());
  const entities = LINES.flatMap((line, index) =>
    Array.from({ length: BUSES_BY_LINE }, (_, turn) => {
      const vehicle = `${index}-${turn}`;
      source.buses.set(vehicle, { line, at });
      return part(2, Buffer.concat([
        part(1, vehicle),
        part(4, Buffer.concat([
          part(1, Buffer.concat([part(1, `T${vehicle}`), part(5, line)])),
          part(2, Buffer.concat([
            decimal(1, -20 + Math.random() * 0.2),
            decimal(2, -44 + Math.random() * 0.1),
          ])),
          number(5, at),
          part(8, part(1, vehicle)),
        ])),
      ]));
    }),
  );
  return Buffer.concat([part(1, Buffer.concat([part(1, '2.0'), number(3, at)])), ...entities]);
}

const web = createServer((_, answer) => answer.end(newReading()));
await new Promise(done => web.listen(0, '0.0.0.0', done));

const joins = [];
const delays = [];
let refused = 0;
let lost = 0;

function openPhone(index) {
  const socket = new WebSocket(`ws://127.0.0.1:${PORT}/live/websocket?vsn=2.0.0`);
  const phone = { socket, buses: new Map() };
  const lines = Array.from(
    { length: LINES_BY_PHONE },
    (_, turn) => LINES[(index * 7 + turn * 31) % LINES.length],
  );
  phone.lines = new Set(lines);
  const began = Date.now();
  let heartbeat;
  socket.onopen = () => {
    lines.forEach((line, turn) =>
      socket.send(JSON.stringify([`${turn}`, `${turn}`, `line:${CITY}:${line}`, 'phx_join', {}])),
    );
    heartbeat = setInterval(
      () => socket.send(JSON.stringify([null, 'h', 'phoenix', 'heartbeat', {}])),
      30_000,
    );
  };
  socket.onmessage = ({ data }) => {
    const [, , , event, message] = JSON.parse(data);
    if (event === 'phx_reply' && message.status !== 'ok') refused++;
    if (event === 'snapshot') joins.push(Date.now() - began);
    if (event === 'changes') delays.push(Date.now() - source.requests.at(-1));
    if (event !== 'snapshot' && event !== 'changes') return;
    message.vehicles.forEach(bus => phone.buses.set(bus.vehicle, bus.at));
    message.removed?.forEach(vehicle => phone.buses.delete(vehicle));
  };
  socket.onclose = () => {
    clearInterval(heartbeat);
    if (!phone.isLeaving) lost++;
  };
  return phone;
}

function wrongBuses({ lines, buses }) {
  const expected = [...source.buses].filter(([, { line }]) => lines.has(line));
  return expected.filter(([vehicle, { at }]) => buses.get(vehicle) !== at).length;
}

try {
  docker('build', '-q', '-t', NAME, 'server');
  docker(
    'run', '-d', '--rm', '--name', NAME, '--memory', '256m', '--read-only', '--tmpfs', '/tmp',
    '--add-host', 'host.docker.internal:host-gateway', '-p', `127.0.0.1:${PORT}:4080`,
    '-v', `${process.cwd()}/data/out:/cities:ro`, '-e', `MOST_CONNECTIONS=${phones}`,
    '-e', `LIVE_SOURCE_BELO_HORIZONTE=http://host.docker.internal:${web.address().port}/`, NAME,
  );
  const isUp = () => fetch(`http://127.0.0.1:${PORT}/health`).then(({ ok }) => ok, () => false);
  for (let tries = 0; !(await isUp()); tries++) {
    if (tries > 60) throw new Error('the server did not start');
    await sleep(500);
  }
  const quiet = memory();
  const open = [];
  for (let index = 0; index < phones; index++) {
    open.push(openPhone(index));
    if (index % 25 === 24) await sleep(100);
  }
  await sleep((seconds * 1000) / 2);
  const busy = memory();
  await sleep((seconds * 1000) / 2);
  const wrong = open.reduce((total, phone) => total + wrongBuses(phone), 0);
  const requests = source.requests.length;
  const gaps = source.requests.slice(1).map((at, index) => at - source.requests[index]);
  open.forEach(phone => {
    phone.isLeaving = true;
    phone.socket.close();
  });
  await sleep(35_000);
  const afterLeaving = source.requests.length;
  await sleep(35_000);

  console.log(`${phones} phones, ${LINES_BY_PHONE} lines each, ${source.buses.size} buses, ${seconds} s`);
  console.log(`first positions: ${summary(joins)}`);
  console.log(`from the source to the phone: ${summary(delays)}, ${delays.length} messages`);
  console.log(`requests to the source: ${requests}, shortest interval ${Math.min(...gaps)} ms`);
  console.log(`requests after everybody left: ${source.requests.length - afterLeaving}`);
  console.log(`memory: ${quiet} quiet, ${busy} with the phones, ${memory()} after`);
  console.log(`refused ${refused}, lost connections ${lost}, wrong buses ${wrong}`);
  const isGood = !refused && !lost && !wrong && source.requests.length === afterLeaving && joins.length === phones * LINES_BY_PHONE;
  console.log(isGood ? 'PASSED' : 'FAILED');
  process.exitCode = isGood ? 0 : 1;
} finally {
  web.close();
  try {
    docker('stop', '-t', '2', NAME);
  } catch {}
}
process.exit();
