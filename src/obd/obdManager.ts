import { parsePID, type PIDCode } from './pidParser';
import type { Frame } from '../trip/tripCalculator';

export type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'lost';

export type ConnectResult =
  | { ok: true }
  | { ok: false; error: string };

export interface OBDManager {
  connect(): Promise<ConnectResult>;
  disconnect(): Promise<void>;
  onFrame(callback: (frame: Frame) => void): () => void;
  onConnectionState(callback: (state: ConnectionState) => void): () => void;
  getConnectionState(): ConnectionState;
}

/**
 * Common ELM327 BLE UART UUIDs.
 * 0xFFF0 service, 0xFFF1 notify, 0xFFF2 write.
 *
 * Adapter variants (for example some Veepeak units on 0x18F0) can override
 * these from the environment without a code change:
 *   VITE_OBD_SERVICE_UUID
 *   VITE_OBD_NOTIFY_UUID
 *   VITE_OBD_WRITE_UUID
 */
export const DEFAULT_OBD_SERVICE_UUID = '0000fff0-0000-1000-8000-00805f9b34fb';
export const DEFAULT_OBD_NOTIFY_UUID = '0000fff1-0000-1000-8000-00805f9b34fb';
export const DEFAULT_OBD_WRITE_UUID = '0000fff2-0000-1000-8000-00805f9b34fb';

const INIT_COMMANDS = ['ATZ', 'ATE0', 'ATL0', 'ATSP0'] as const;
const POLL_ORDER: PIDCode[] = ['010D', '010C', '0105', '0104', '0111', '012F'];
const NO_BLUETOOTH_MESSAGE = 'Live Mode requires Chrome with Bluetooth enabled.';

type Waiter = {
  resolve: (payload: string) => void;
  reject: (err: Error) => void;
};

function uuidFromEnv(value: string | undefined, fallback: string): string {
  const trimmed = value?.trim();
  return trimmed ? trimmed : fallback;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export class Elm327Manager implements OBDManager {
  private state: ConnectionState = 'disconnected';
  private device: BluetoothDevice | null = null;
  private writeChar: BluetoothRemoteGATTCharacteristic | null = null;
  private notifyChar: BluetoothRemoteGATTCharacteristic | null = null;
  private frameCallbacks = new Set<(frame: Frame) => void>();
  private stateCallbacks = new Set<(state: ConnectionState) => void>();
  private buffer = '';
  private waiter: Waiter | null = null;
  private running = false;
  private intentionalDisconnect = false;
  private values: Record<PIDCode, number> = {
    '010D': 0,
    '010C': 0,
    '0105': 0,
    '0104': 0,
    '0111': 0,
    '012F': 0,
  };

  private readonly serviceUuid = uuidFromEnv(import.meta.env.VITE_OBD_SERVICE_UUID, DEFAULT_OBD_SERVICE_UUID);
  private readonly notifyUuid = uuidFromEnv(import.meta.env.VITE_OBD_NOTIFY_UUID, DEFAULT_OBD_NOTIFY_UUID);
  private readonly writeUuid = uuidFromEnv(import.meta.env.VITE_OBD_WRITE_UUID, DEFAULT_OBD_WRITE_UUID);

  getConnectionState(): ConnectionState {
    return this.state;
  }

  onFrame(callback: (frame: Frame) => void): () => void {
    this.frameCallbacks.add(callback);
    return () => {
      this.frameCallbacks.delete(callback);
    };
  }

  onConnectionState(callback: (state: ConnectionState) => void): () => void {
    this.stateCallbacks.add(callback);
    return () => {
      this.stateCallbacks.delete(callback);
    };
  }

  async connect(): Promise<ConnectResult> {
    if (this.state === 'connecting') {
      return { ok: false, error: 'Already connecting.' };
    }
    if (this.state === 'connected') {
      return { ok: true };
    }

    const bluetooth = typeof navigator === 'undefined' ? undefined : navigator.bluetooth;
    if (!bluetooth) {
      this.setState('disconnected');
      return { ok: false, error: NO_BLUETOOTH_MESSAGE };
    }

    this.intentionalDisconnect = false;
    this.setState('connecting');

    try {
      const device = await bluetooth.requestDevice({
        filters: [{ services: [this.serviceUuid] }],
        optionalServices: [this.serviceUuid],
      });
      if (!device.gatt) {
        throw new Error('GATT server unavailable');
      }

      this.device = device;
      device.addEventListener('gattserverdisconnected', this.onGattDisconnected);

      const server = await device.gatt.connect();
      const service = await server.getPrimaryService(this.serviceUuid);
      this.notifyChar = await service.getCharacteristic(this.notifyUuid);
      this.writeChar = await service.getCharacteristic(this.writeUuid);
      this.notifyChar.addEventListener('characteristicvaluechanged', this.handleNotification);
      await this.notifyChar.startNotifications();

      for (const cmd of INIT_COMMANDS) {
        const reply = await this.transact(cmd, cmd === 'ATZ' ? 4_000 : 2_000);
        const upper = reply.toUpperCase();
        if (!upper.includes('OK') && !upper.includes('ELM327')) {
          throw new Error(`Unexpected reply to ${cmd}`);
        }
      }

      this.running = true;
      this.setState('connected');
      void this.pollLoop();
      return { ok: true };
    } catch (err) {
      await this.shutdownLink();
      this.setState('disconnected');
      return { ok: false, error: friendlyConnectError(err) };
    }
  }

  async disconnect(): Promise<void> {
    this.intentionalDisconnect = true;
    this.running = false;
    this.failWaiter('Disconnected');
    try {
      this.device?.gatt?.disconnect();
    } catch {
      // The link may already be gone.
    }
    this.detachListeners();
    this.setState('disconnected');
  }

  private async pollLoop(): Promise<void> {
    while (this.running) {
      const started = Date.now();
      await this.pollOnce();
      if (!this.running) return;
      const pause = Math.max(0, 50 - (Date.now() - started));
      if (pause > 0) await delay(pause);
    }
  }

  private async pollOnce(): Promise<void> {
    for (const pid of POLL_ORDER) {
      if (!this.running) return;
      try {
        const raw = await this.transact(pid, 1_500);
        const parsed = parsePID(pid, raw);
        if (parsed.ok) this.values[pid] = parsed.value;
      } catch {
        // Keep the previous value for this PID and continue the cycle.
      }
    }
    if (!this.running) return;
    const frame = this.toFrame();
    for (const callback of this.frameCallbacks) callback(frame);
  }

  private toFrame(): Frame {
    return {
      timestamp: Date.now(),
      speedKmh: this.values['010D'],
      rpm: this.values['010C'],
      coolantCelsius: this.values['0105'],
      loadPercent: this.values['0104'],
      throttlePercent: this.values['0111'],
      fuelPercent: this.values['012F'],
    };
  }

  private transact(cmd: string, timeoutMs: number): Promise<string> {
    this.buffer = '';
    return new Promise((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const waiter: Waiter = {
        resolve: (payload) => {
          clearTimeout(timer);
          if (this.waiter === waiter) this.waiter = null;
          resolve(payload);
        },
        reject: (err) => {
          clearTimeout(timer);
          if (this.waiter === waiter) this.waiter = null;
          reject(err);
        },
      };
      this.waiter = waiter;
      timer = setTimeout(() => {
        if (this.waiter === waiter) {
          waiter.reject(new Error(`Timed out waiting for ${cmd}`));
        }
      }, timeoutMs);

      void this.writeCommand(cmd).catch((err: unknown) => {
        waiter.reject(err instanceof Error ? err : new Error('OBD write failed'));
      });
    });
  }

  private async writeCommand(cmd: string): Promise<void> {
    const characteristic = this.writeChar;
    if (!characteristic) throw new Error('OBD write characteristic is not ready.');
    const data = new TextEncoder().encode(`${cmd}\r`);
    const properties = characteristic.properties;
    if (properties?.writeWithoutResponse && !properties.write && characteristic.writeValueWithoutResponse) {
      await characteristic.writeValueWithoutResponse(data);
      return;
    }
    try {
      await characteristic.writeValue(data);
    } catch (err) {
      if (characteristic.writeValueWithoutResponse) {
        await characteristic.writeValueWithoutResponse(data);
        return;
      }
      throw err;
    }
  }

  private handleNotification = (event: Event): void => {
    const target = event.target as BluetoothRemoteGATTCharacteristic | null;
    const value = target?.value;
    if (!value) return;
    this.buffer += new TextDecoder().decode(value);
    if (this.buffer.includes('>') && this.waiter) {
      const payload = this.buffer;
      this.buffer = '';
      this.waiter.resolve(payload);
    }
  };

  private onGattDisconnected = (): void => {
    this.running = false;
    this.failWaiter('Connection lost');
    this.detachListeners();
    this.setState(this.intentionalDisconnect ? 'disconnected' : 'lost');
  };

  private failWaiter(message: string): void {
    this.waiter?.reject(new Error(message));
  }

  private detachListeners(): void {
    if (this.notifyChar) {
      this.notifyChar.removeEventListener('characteristicvaluechanged', this.handleNotification);
      void this.notifyChar.stopNotifications?.().catch(() => undefined);
    }
    if (this.device) {
      this.device.removeEventListener('gattserverdisconnected', this.onGattDisconnected);
    }
    this.notifyChar = null;
    this.writeChar = null;
    this.device = null;
    this.buffer = '';
  }

  private async shutdownLink(): Promise<void> {
    this.intentionalDisconnect = true;
    this.running = false;
    this.failWaiter('Connection closed');
    try {
      this.device?.gatt?.disconnect();
    } catch {
      // Ignore disconnect errors while recovering from a failed connect.
    }
    this.detachListeners();
  }

  private setState(next: ConnectionState): void {
    this.state = next;
    for (const callback of this.stateCallbacks) callback(next);
  }
}

function friendlyConnectError(err: unknown): string {
  if (err instanceof DOMException && err.name === 'NotFoundError') {
    return 'Bluetooth device selection was cancelled.';
  }
  if (err instanceof Error && /cancel/i.test(err.message)) {
    return 'Bluetooth device selection was cancelled.';
  }
  return 'Could not connect to the OBD adapter.';
}

export const obdManager: OBDManager = new Elm327Manager();
