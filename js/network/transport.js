/**
 * Interface de transport (archi §7). Le réseau réel est PeerJS ;
 * memoryTransport sert aux tests UI sans réseau.
 *
 * Transport attendu:
 *   open(): Promise<void>
 *   send(peerId, message): void
 *   onMessage(callback(peerId, message)): void
 *   onStatus(callback(status)): void
 *   close(): void
 */

export function createTransportStub() {
  return {
    open: function () { return Promise.resolve(); },
    send: function () {},
    onMessage: function () {},
    onStatus: function () {},
    close: function () {}
  };
}
