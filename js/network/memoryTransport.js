/**
 * Transport local en mémoire : deux transports dans la même page s'échangent
 * des messages (tests/intégration UI sans PeerJS).
 */
export function createMemoryPair(idA, idB) {
  var nodes = {};

  function makeNode(id) {
    return {
      id: id,
      open: function () { return Promise.resolve(); },
      send: function (to, message) {
        var target = nodes[to];
        if (target) {
          setTimeout(function () { target.receive(id, message); }, 0);
        }
      },
      onMessage: function (cb) { this._onMessage = cb; },
      onStatus: function (cb) { this._onStatus = cb; },
      receive: function (from, message) {
        if (this._onMessage) this._onMessage(from, message);
      },
      close: function () {}
    };
  }

  nodes[idA] = makeNode(idA);
  nodes[idB] = makeNode(idB);

  return { a: nodes[idA], b: nodes[idB] };
}
