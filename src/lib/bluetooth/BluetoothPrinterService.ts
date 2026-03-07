/**
 * BluetoothPrinterService — Web Bluetooth API integration
 * for SEZNIK Veer (MPT-II) thermal printers.
 *
 * Usage:
 *   const printer = new BluetoothPrinterService();
 *   await printer.connect();
 *   await printer.print(dataUint8Array);
 *   printer.disconnect();
 */

const PRINTER_SERVICE_UUID = "000018f0-0000-1000-8000-00805f9b34fb";
const PRINTER_CHARACTERISTIC_UUID = "00002af1-0000-1000-8000-00805f9b34fb";
const CHUNK_SIZE = 512;

export class BluetoothPrinterService {
    private device: BluetoothDevice | null = null;
    private characteristic: BluetoothRemoteGATTCharacteristic | null = null;
    private _connected = false;

    get isConnected(): boolean {
        return this._connected;
    }

    get deviceName(): string {
        return this.device?.name ?? "Unknown";
    }

    /** Request and connect to a Bluetooth thermal printer */
    async connect(): Promise<boolean> {
        try {
            if (!navigator.bluetooth) {
                throw new Error("Web Bluetooth is not supported in this browser.");
            }

            this.device = await navigator.bluetooth.requestDevice({
                filters: [{ services: [PRINTER_SERVICE_UUID] }],
                optionalServices: [PRINTER_SERVICE_UUID],
            });

            if (!this.device.gatt) {
                throw new Error("GATT not available on device.");
            }

            const server = await this.device.gatt.connect();
            const service = await server.getPrimaryService(PRINTER_SERVICE_UUID);
            this.characteristic = await service.getCharacteristic(
                PRINTER_CHARACTERISTIC_UUID
            );

            this._connected = true;

            this.device.addEventListener("gattserverdisconnected", () => {
                this._connected = false;
                this.characteristic = null;
            });

            return true;
        } catch (err) {
            console.error("Bluetooth connection failed:", err);
            this._connected = false;
            return false;
        }
    }

    /** Send data to the printer in chunks */
    async print(data: Uint8Array): Promise<boolean> {
        if (!this.characteristic || !this._connected) {
            throw new Error("Printer not connected. Call connect() first.");
        }

        try {
            for (let offset = 0; offset < data.length; offset += CHUNK_SIZE) {
                const chunk = data.slice(offset, offset + CHUNK_SIZE);
                await this.characteristic.writeValueWithoutResponse(chunk);
                // Small delay between chunks for printer buffer
                await new Promise((r) => setTimeout(r, 50));
            }
            return true;
        } catch (err) {
            console.error("Print failed:", err);
            return false;
        }
    }

    /** Disconnect from the printer */
    disconnect(): void {
        if (this.device?.gatt?.connected) {
            this.device.gatt.disconnect();
        }
        this._connected = false;
        this.characteristic = null;
        this.device = null;
    }
}

/** Singleton instance */
let printerInstance: BluetoothPrinterService | null = null;

export function getPrinterService(): BluetoothPrinterService {
    if (!printerInstance) {
        printerInstance = new BluetoothPrinterService();
    }
    return printerInstance;
}
