export function createTransportStub() {
  return {
    open: function () { return Promise.resolve(); },
    send: function () {},
    onMessage: function () {},
    onStatus: function () {},
    close: function () {}
  };
}
