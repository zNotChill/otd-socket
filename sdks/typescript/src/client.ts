
import { ClientBoundEvents } from "./protocol/clientbound/ClientBoundEvents";
import type { ClientBoundMessage } from "./protocol/clientbound/ClientBoundMessage";
import type { ServerBoundMessage } from "./protocol/serverbound/ServerBoundMessage";

export class OtdSocketClient {
    readonly server = new ClientBoundEvents();

    private socket?: WebSocket;

    get connected(): boolean {
        return this.socket?.readyState === WebSocket.OPEN;
    }

    async connect(url = "ws://localhost:5050"): Promise<void> {
        await this.close();

        const socket = new WebSocket(url);
        this.socket = socket;

        socket.addEventListener("message", event => {
            if (this.socket !== socket || typeof event.data !== "string")
                return;

            const message = JSON.parse(event.data) as ClientBoundMessage;
            this.server.dispatch(message);
        });

        socket.addEventListener("close", () => {
            if (this.socket === socket)
                this.socket = undefined;
        });

        await new Promise<void>((resolve, reject) => {
            socket.addEventListener("open", () => resolve(), { once: true });

            socket.addEventListener("error", () => {
                if (this.socket === socket)
                    this.socket = undefined;

                reject(new Error("WebSocket connection failed"));
            }, { once: true });

            socket.addEventListener("close", () => {
                if (socket.readyState !== WebSocket.OPEN)
                    reject(new Error("WebSocket closed before connecting"));
            }, { once: true });
        });
    }

    send(message: ServerBoundMessage): void {
        const socket = this.socket;

        if (!socket || socket.readyState !== WebSocket.OPEN)
            throw new Error("Not connected");

        socket.send(JSON.stringify(message));
    }

    setTickRate(tickRate: number): void {
        this.send({
            type: "setTickRate",
            tickRate
        });
    }

    async close(): Promise<void> {
        const socket = this.socket;
        this.socket = undefined;

        if (!socket || socket.readyState === WebSocket.CLOSED)
            return;

        await new Promise<void>(resolve => {
            socket.addEventListener("close", () => resolve(), { once: true });
            socket.close();
        });
    }
}
