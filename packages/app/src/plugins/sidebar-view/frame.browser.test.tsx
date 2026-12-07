import React, { useMemo } from "react";
import { createRoot, type Root } from "react-dom/client";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { act, fireEvent, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ToastApiProvider } from "@/contexts/toast-api-context";
import { defaultHostAppearance } from "@/hosts/appearance";
import {
  getHostRuntimeStore,
  type HostRuntimeConnectionStatus,
  type HostRuntimeSnapshot,
} from "@/runtime/host-runtime";
import type { HostProfile } from "@/types/host-connection";
import appPackage from "../../../package.json";
import { pluginExecutionApprovals } from "../execution-approval";
import { pluginRegistry } from "../registry";
import { SidebarViewFrame } from "./frame";
import { SidebarViewPicker, SidebarViewSlot } from "./index";
import { useSidebarViewSelection, type SidebarViewStorage } from "./selection";

const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const storageKey = "sidebar.view";
const pluginId = "example";
const storedViewId = "example/workspaces";
const firstHostId = "sidebar-host-a";
const secondHostId = "sidebar-host-b";
const pluginClient = new DaemonClient({
  url: "ws://127.0.0.1:1",
  clientId: "sidebar-test",
  reconnect: { enabled: false },
});
const noop = () => {};
const toast = { show: () => noop, copied: noop, error: noop };
const clientBundle = `(function(require) {
  const { createElement } = require("react");
  return { default(plugin) {
    plugin.addSidebarView({ id: "workspaces", title: "Workspaces", Component() {
      return createElement("div", null, "Stored plugin sidebar");
    } });
    return () => {};
  } };
})`;

let root: Root | null = null;
let container: HTMLDivElement | null = null;
let defaultRenders = 0;
function DefaultView() {
  defaultRenders++;
  return <div>Default sidebar</div>;
}
function PluginView() {
  return <div>Stored plugin sidebar</div>;
}
function Sidebar({ storage }: { storage: SidebarViewStorage }) {
  const selection = useSidebarViewSelection(storage);
  const fallback = useMemo(() => <DefaultView />, []);
  const selected =
    selection.state.status === "ready" && selection.state.selection === "example/workspaces";
  const view = selected ? <PluginView /> : null;
  return (
    <SidebarViewFrame state={selection.state} fallback={fallback} reload={selection.reload}>
      {view}
    </SidebarViewFrame>
  );
}
afterEach(async () => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  defaultRenders = 0;
  client.clear();
  onlineManager.setOnline(true);
  for (const hostId of [firstHostId, secondHostId]) {
    pluginRegistry.removeHost(hostId);
    pluginExecutionApprovals.clearPlugin(hostId, pluginId);
  }
  vi.restoreAllMocks();
  await AsyncStorage.removeItem(storageKey);
});

function deferredStorage() {
  let finishRead: (value: string) => void = () => {
    throw new Error("Read not started");
  };
  const read = new Promise<string>((resolve) => {
    finishRead = resolve;
  });
  const storage: SidebarViewStorage = { getItem: () => read, setItem: async () => {} };
  return { storage, finishRead };
}

it("never renders the default before a stored plugin selection is known", async () => {
  const { storage, finishRead } = deferredStorage();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () =>
    root?.render(
      <QueryClientProvider client={client}>
        <Sidebar storage={storage} />
      </QueryClientProvider>,
    ),
  );
  expect(defaultRenders).toBe(0);
  await act(async () => {
    finishRead("example/workspaces");
  });
  await expect.poll(() => container?.textContent).toContain("Stored plugin sidebar");
  expect(defaultRenders).toBe(0);
});

function host(serverId: string): HostProfile {
  return {
    serverId,
    label: serverId,
    appearance: defaultHostAppearance(),
    lifecycle: {},
    connections: [],
    preferredConnectionId: null,
    createdAt: "2026-12-07T00:00:00Z",
    updatedAt: "2026-12-07T00:00:00Z",
  };
}

function setHosts(...statuses: [string, HostRuntimeConnectionStatus][]) {
  const store = getHostRuntimeStore();
  const snapshots = new Map<string, HostRuntimeSnapshot>();
  for (const [serverId, connectionStatus] of statuses) {
    snapshots.set(serverId, {
      serverId,
      connectionStatus,
      activeConnectionId: null,
      activeConnection: null,
      client: null,
      lastError: null,
      lastOnlineAt: null,
      agentDirectoryStatus: "idle",
      agentDirectoryError: null,
      hasEverLoadedAgentDirectory: false,
      probeByConnectionId: new Map(),
      clientGeneration: 0,
      connectionEpoch: 0,
    });
  }
  vi.spyOn(store, "getHostRegistryStatus").mockReturnValue("ready");
  vi.spyOn(store, "getHosts").mockReturnValue(statuses.map(([hostId]) => host(hostId)));
  vi.spyOn(store, "getSnapshot").mockImplementation((serverId) => snapshots.get(serverId) ?? null);
}

function installCatalog(hostId: string, bundle: string | null) {
  pluginExecutionApprovals.setDecision(hostId, pluginId, "approved");
  const catalog = bundle
    ? [{ id: pluginId, clientBundle: bundle, requirements: { paseo: `>=${appPackage.version}` } }]
    : [];
  pluginRegistry.installCatalog(hostId, catalog, {
    client: pluginClient,
    audio: { play: async () => 0 },
  });
  pluginRegistry.setCatalogStatus(hostId, "ready");
}

function renderSlot() {
  act(() =>
    root?.render(
      <QueryClientProvider client={client}>
        <ToastApiProvider api={toast}>
          <SidebarViewSlot dismiss={noop}>
            <DefaultView />
          </SidebarViewSlot>
          <SidebarViewPicker />
        </ToastApiProvider>
      </QueryClientProvider>,
    ),
  );
}

async function mountSlot(storedSelection: string) {
  await AsyncStorage.setItem(storageKey, storedSelection);
  const element = document.createElement("div");
  container = element;
  document.body.appendChild(element);
  root = createRoot(element);
  renderSlot();
  return within(element);
}

it("keeps the stored sidebar on a loading placeholder until another host supplies it", async () => {
  vi.spyOn(getHostRuntimeStore(), "getHostRegistryStatus").mockReturnValue("loading");
  const sidebar = await mountSlot(storedViewId);
  await sidebar.findByRole("button", { name: "Use default view" });
  await expect.element(sidebar.getByRole("button", { name: "View: Loading..." })).toBeVisible();
  expect(defaultRenders).toBe(0);

  setHosts([firstHostId, "online"], [secondHostId, "idle"]);
  renderSlot();
  act(() => installCatalog(firstHostId, null));
  await expect.element(sidebar.getByRole("button", { name: "Use default view" })).toBeVisible();
  expect(defaultRenders).toBe(0);

  act(() => installCatalog(secondHostId, clientBundle));
  await sidebar.findByText("Stored plugin sidebar");
  expect(defaultRenders).toBe(0);

  setHosts([firstHostId, "online"], [secondHostId, "offline"]);
  renderSlot();
  await expect.element(sidebar.getByText("Stored plugin sidebar")).toBeVisible();

  setHosts([firstHostId, "online"], [secondHostId, "online"]);
  renderSlot();
  act(() => installCatalog(secondHostId, null));
  await sidebar.findByText("Default sidebar");
  await expect
    .element(
      sidebar.getByText("The selected view is unavailable or disabled. Showing Default view."),
    )
    .toBeVisible();
  expect(await AsyncStorage.getItem(storageKey)).toBe(storedViewId);
});

it("falls back when the catalog fails or the host is offline and restores the plugin after reconnecting", async () => {
  setHosts([firstHostId, "online"], [secondHostId, "offline"]);
  const sidebar = await mountSlot(storedViewId);
  await sidebar.findByRole("button", { name: "Use default view" });

  act(() => pluginRegistry.setCatalogStatus(firstHostId, "error"));
  await sidebar.findByText("Default sidebar");
  expect(sidebar.queryByRole("button", { name: "Use default view" })).toBeNull();
  expect(await AsyncStorage.getItem(storageKey)).toBe(storedViewId);

  setHosts([firstHostId, "online"], [secondHostId, "online"]);
  renderSlot();
  act(() => installCatalog(secondHostId, clientBundle));
  await sidebar.findByText("Stored plugin sidebar");
});

it("lets the user choose Default view while the selected plugin host is still connecting", async () => {
  setHosts([firstHostId, "connecting"]);
  onlineManager.setOnline(false);
  const sidebar = await mountSlot(storedViewId);
  const useDefault = await sidebar.findByRole("button", { name: "Use default view" });
  fireEvent.click(useDefault);
  await sidebar.findByText("Default sidebar");
  expect(await AsyncStorage.getItem(storageKey)).toBe("default");

  act(() => installCatalog(firstHostId, clientBundle));
  await expect.element(sidebar.getByText("Default sidebar")).toBeVisible();
  expect(sidebar.queryByText("Stored plugin sidebar")).toBeNull();
});
