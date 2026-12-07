import type { Page } from "@playwright/test";
import { daemonWsRoutePattern } from "./daemon-port";

type PluginResponse = "plugin.catalog.get.response" | "plugin.rpc.invoke.response";

/** Let the daemon answer normally, but let the test decide when the browser receives the reply. */
export async function holdNextPluginResponses<Type extends PluginResponse>(
  page: Page,
  ...types: Type[]
) {
  const replies = new Map(types.map((type) => [type, Promise.withResolvers<() => void>()]));
  const waiting = new Map<string, PromiseWithResolvers<() => void>>(replies);
  await page.routeWebSocket(daemonWsRoutePattern(), (browser) => {
    const daemon = browser.connectToServer();
    daemon.onMessage((message) => {
      if (typeof message === "string") {
        const frame = JSON.parse(message);
        const type = frame.type === "session" ? frame.message?.type : undefined;
        const reply = waiting.get(type);
        if (reply) {
          waiting.delete(type);
          reply.resolve(() => browser.send(message));
          return;
        }
      }
      browser.send(message);
    });
  });
  return (type: Type) => replies.get(type)!.promise;
}
