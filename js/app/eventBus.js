/**
 * Bus d'événements applicatif (EventTarget).
 * Noms recommandés : peer:*, room:*, game:*, net:*, tournament:*, ui:*.
 */
class AppEventBus extends EventTarget {
  emit(name, detail = undefined) {
    this.dispatchEvent(new CustomEvent(name, { detail }));
    return this;
  }

  on(name, handler) {
    this.addEventListener(name, handler);
    return () => this.off(name, handler);
  }

  off(name, handler) {
    this.removeEventListener(name, handler);
    return this;
  }

  once(name, handler) {
    const wrapped = (event) => {
      this.off(name, wrapped);
      handler(event);
    };
    this.on(name, wrapped);
    return () => this.off(name, wrapped);
  }
}

export const bus = new AppEventBus();
