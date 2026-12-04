import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_OBD_NOTIFY_UUID,
  DEFAULT_OBD_SERVICE_UUID,
  DEFAULT_OBD_WRITE_UUID,
  Elm327Manager,
} from './obdManager';
import type { Frame } from '../trip/tripCalculator';

interface MockLink {
  requestDevice: ReturnType<typeof vi.fn>;
  writes: string[];
  disconnectListeners: Array<() => void>;
}

function installBluetooth(responses: Record<string, string>): MockLink {
  const disconnectListeners: Array<() => void> = [];
  const notifyListeners: Array<(event: Event) => void> = [];
  const writes: string[] = [];

  const notifyChar = {
    value: null as DataView | null,
    properties: { notify: true },
    addEventListener(type: string, fn: (event: Event) => void) {
      if (type === 'characteristicvaluechanged') notifyListeners.push(fn);
    },
    removeEventListener() {
      notifyListeners.length = 0;
    },
    startNotifications: async () => notifyChar,
    stopNotifications: async () => notifyChar,
  };

  const writeChar = {
    properties: { write: true },
    async writeValue(data: BufferSource) {
      const cmd = new TextDecoder().decode(data).replace(/\r/g, '').trim();
      writes.push(cmd);
      const body = responses[cmd] ?? 'OK\r\n>';
      const bytes = new TextEncoder().encode(body);
      notifyChar.value = new DataView(bytes.buffer);
      for (const listener of [...notifyListeners]) {
        listener({ target: notifyChar } as unknown as Event);
      }
    },
  };

  const device = {
    gatt: {
      connect: async () => ({
        getPrimaryService: async () => ({
          getCharacteristic: async (uuid: string) => (uuid.includes('fff2') ? writeChar : notifyChar),
        }),
      }),
      disconnect() {
        for (const listener of [...disconnectListeners]) listener();
      },
    },
    addEventListener(type: string, fn: () => void) {
      if (type === 'gattserverdisconnected') disconnectListeners.push(fn);
    },
    removeEventListener() {
      disconnectListeners.length = 0;
    },
  };

  const requestDevice = vi.fn(async () => device);
  Object.defineProperty(navigator, 'bluetooth', {
    configurable: true,
    value: { requestDevice },
  });

  return { requestDevice, writes, disconnectListeners };
}

const HAPPY_REPLIES: Record<string, string> = {
  ATZ: 'ELM327 v1.5\r\n>',
  ATE0: 'OK\r\n>',
  ATL0: 'OK\r\n>',
  ATSP0: 'OK\r\n>',
  '010D': '41 0D 3C\r\n>',
  '010C': '41 0C 1A F8\r\n>',
  '0105': '41 05 7B\r\n>',
  '0104': '41 04 80\r\n>',
  '0111': '41 11 40\r\n>',
  '012F': '41 2F A0\r\n>',
};

afterEach(() => {
  Reflect.deleteProperty(navigator, 'bluetooth');
});

describe('OBD manager', () => {
  it('exports the common ELM327 BLE UUIDs', () => {
    expect(DEFAULT_OBD_SERVICE_UUID.toLowerCase()).toContain('fff0');
    expect(DEFAULT_OBD_NOTIFY_UUID.toLowerCase()).toContain('fff1');
    expect(DEFAULT_OBD_WRITE_UUID.toLowerCase()).toContain('fff2');
  });

  it('returns an error when Web Bluetooth is unavailable and stays disconnected', async () => {
    const manager = new Elm327Manager();
    const result = await manager.connect();
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/Chrome with Bluetooth/);
    expect(manager.getConnectionState()).toBe('disconnected');
  });

  it('filters the device picker to the FFF0 service, initialises the adapter, and emits a frame', async () => {
    const link = installBluetooth(HAPPY_REPLIES);
    const manager = new Elm327Manager();
    const frames: Frame[] = [];
    const states: string[] = [];
    manager.onFrame((frame) => frames.push(frame));
    manager.onConnectionState((state) => states.push(state));

    const result = await manager.connect();
    expect(result.ok).toBe(true);
    expect(link.requestDevice).toHaveBeenCalledWith(expect.objectContaining({
      filters: [{ services: [DEFAULT_OBD_SERVICE_UUID] }],
    }));
    expect(link.writes.slice(0, 4)).toEqual(['ATZ', 'ATE0', 'ATL0', 'ATSP0']);

    await vi.waitFor(() => {
      expect(frames.length).toBeGreaterThan(0);
    });

    expect(frames[0]).toMatchObject({
      speedKmh: 60,
      rpm: 1726,
      coolantCelsius: 83,
    });
    expect(frames[0].loadPercent).toBeCloseTo(50.2, 1);
    expect(states).toContain('connected');

    await manager.disconnect();
    expect(manager.getConnectionState()).toBe('disconnected');
  });

  it('marks the link lost when the GATT server disconnects unexpectedly', async () => {
    const link = installBluetooth(HAPPY_REPLIES);
    const manager = new Elm327Manager();
    await manager.connect();
    link.disconnectListeners.forEach((listener) => listener());
    expect(manager.getConnectionState()).toBe('lost');
    await manager.disconnect();
  });
});
