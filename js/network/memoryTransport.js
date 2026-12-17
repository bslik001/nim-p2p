/**
 * Transport local en mémoire : plusieurs nœuds dans la même page s'échangent
 * des messages (tests/intégration UI sans PeerJS).
 */
export function createMemoryNetwork() {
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
      close: function () { delete nodes[id]; }
    };
  }

  return {
    node: function (id) {
      if (!nodes[id]) nodes[id] = makeNode(id);
      return nodes[id];
    },
    ids: function () { return Object.keys(nodes); }
  };
}

export function createMemoryPair(idA, idB) {
  var net = createMemoryNetwork();
  return { a: net.node(idA), b: net.node(idB) };
}
