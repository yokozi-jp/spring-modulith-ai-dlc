export const loadOrders = (): Promise<Response> => fetch("/api/orders");

export const createRequest = (): XMLHttpRequest => new XMLHttpRequest();
