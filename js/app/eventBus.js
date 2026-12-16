/**
 * Bus d'événements applicatif (EventTarget).
 * Noms recommandés : peer:*, room:*, game:*, net:*, tournament:*, ui:*.
 */
export var bus = new EventTarget();

export function emit(name, detail) {
  bus.dispatchEvent(new CustomEvent(name, { detail: detail }));
}

export function on(name, handler) {
  bus.addEventListener(name, handler);
}

export function off(name, handler) {
  bus.removeEventListener(name, handler);
}
