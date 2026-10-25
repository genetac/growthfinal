// Controlled transports for the real client outbox/Prisma contract tests.
// The production package never imports this file.
async function send(channel, ...args) {
  const harness = globalThis.deliveryHarness;
  harness.calls.push(channel);
  return harness.send(channel, ...args);
}
export const emailOrderEvent = (...args) => send('customer', ...args);
export const emailReservationEvent = (...args) => send('customer', ...args);
export const notifyRestaurant = (...args) => send('restaurant', ...args);
export const sendPushToSubscription = (id, ...args) => send('push:' + id, ...args);
