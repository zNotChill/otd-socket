// src/protocol/clientbound/ClientBoundEvents.ts
class ClientBoundEvents {
  penReport;
  deviceList;
  dispatch(message) {
    switch (message.type) {
      case "penReport":
        this.penReport?.(message);
        break;
      case "deviceList":
        this.deviceList?.(message);
        break;
    }
  }
}

// src/client.ts
class OtdSocketClient {
  server = new ClientBoundEvents;
  socket;
  get connected() {
    return this.socket?.readyState === WebSocket.OPEN;
  }
  async connect(url = "ws://localhost:5050") {
    await this.close();
    const socket = new WebSocket(url);
    this.socket = socket;
    socket.addEventListener("message", (event) => {
      if (this.socket !== socket || typeof event.data !== "string")
        return;
      const message = JSON.parse(event.data);
      this.server.dispatch(message);
    });
    socket.addEventListener("close", () => {
      if (this.socket === socket)
        this.socket = undefined;
    });
    await new Promise((resolve, reject) => {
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
  send(message) {
    const socket = this.socket;
    if (!socket || socket.readyState !== WebSocket.OPEN)
      throw new Error("Not connected");
    socket.send(JSON.stringify(message));
  }
  setTickRate(tickRate) {
    this.send({
      type: "setTickRate",
      tickRate
    });
  }
  async close() {
    const socket = this.socket;
    this.socket = undefined;
    if (!socket || socket.readyState === WebSocket.CLOSED)
      return;
    await new Promise((resolve) => {
      socket.addEventListener("close", () => resolve(), { once: true });
      socket.close();
    });
  }
}
export {
  OtdSocketClient
};
