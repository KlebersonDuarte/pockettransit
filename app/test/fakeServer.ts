type Frame = [string | null, string | null, string, string, unknown];

/** The other side of the connection, with the same messages as the Phoenix server. */
export class FakeServer {
  static connections: FakeServer[] = [];
  static isUp = true;
  static refuses: string | null = null;

  static start() {
    FakeServer.connections = [];
    FakeServer.isUp = true;
    FakeServer.refuses = null;
    Object.assign(globalThis, { WebSocket: FakeServer });
  }

  static get current(): FakeServer | undefined {
    return FakeServer.connections.filter(({ readyState }) => readyState < 2)[0];
  }

  static say(line: string, event: string, content: object) {
    FakeServer.current?.push([null, null, `line:vila:${line}`, event, content]);
  }

  readyState = 0;
  bufferedAmount = 0;
  joined: string[] = [];
  onopen?: () => void;
  onclose?: (event: object) => void;
  onerror?: (event: object) => void;
  onmessage?: (event: { data: string }) => void;

  constructor(readonly address: string) {
    FakeServer.connections.push(this);
    setTimeout(() => {
      if (!FakeServer.isUp) return this.end();
      this.readyState = 1;
      this.onopen?.();
    });
  }

  send(text: string) {
    const [joinRef, ref, topic, event]: Frame = JSON.parse(text);
    const isRefused = event === 'phx_join' && FakeServer.refuses !== null;
    if (event === 'phx_join' && !isRefused) this.joined.push(topic);
    const reply = isRefused
      ? { status: 'error', response: { reason: FakeServer.refuses } }
      : { status: 'ok', response: {} };
    setTimeout(() => this.push([joinRef, ref, topic, 'phx_reply', reply]));
  }

  close() {
    this.end();
  }

  end() {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.onclose?.({ code: 1006 });
  }

  private push(frame: Frame) {
    if (this.readyState === 1)
      this.onmessage?.({ data: JSON.stringify(frame) });
  }
}
