// src/protocol/serverbound/ServerBoundEvents.ts
class ServerBoundEvents {
  setTickRate;
  getDevices;
  dispatch(message) {
    switch (message.type) {
      case "setTickRate":
        this.setTickRate?.(message);
        break;
      case "getDevices":
        this.getDevices?.(message);
        break;
    }
  }
}
export {
  ServerBoundEvents
};
