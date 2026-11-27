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
export {
  ClientBoundEvents
};
