export const loadByFetch = (): Promise<Response> => fetch("/api/orders");
export const loadByGlobalThis = (): Promise<Response> => globalThis.fetch("/api/orders");
export const loadByWindow = (): Promise<Response> => window.fetch("/api/orders");
export const createRequest = (): XMLHttpRequest => new XMLHttpRequest();
