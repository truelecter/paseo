import { useMemo, useSyncExternalStore } from "react";
import {
  useHostRegistryStatus,
  useHostRuntimeConnectionStatuses,
  useHosts,
} from "@/runtime/host-runtime";
import { pluginRegistry, useInstalledPlugins } from "../registry";
import type { InstalledPlugin } from "../types";

export interface SidebarViewEntry {
  id: string;
  title: string;
  plugin: InstalledPlugin;
  view: InstalledPlugin["sidebarViews"][number];
}

function sidebarViews(plugins: readonly InstalledPlugin[]): SidebarViewEntry[] {
  const entries = new Map<string, SidebarViewEntry>();
  for (const plugin of plugins) {
    for (const view of plugin.sidebarViews) {
      const id = `${plugin.id}/${view.id}`;
      if (!entries.has(id))
        entries.set(id, {
          id,
          title: plugin.i18n.resolve(view.title, plugin.locale),
          plugin,
          view,
        });
    }
  }
  return [...entries.values()];
}

export function useSidebarViewCatalog(selection: string | null) {
  const installed = useInstalledPlugins();
  const views = useMemo(() => sidebarViews(installed), [installed]);
  const entry = views.find((view) => view.id === selection);
  const hosts = useHosts();
  const hostIds = useMemo(() => hosts.map((host) => host.serverId), [hosts]);
  const registryStatus = useHostRegistryStatus();
  const connectionStatuses = useHostRuntimeConnectionStatuses(hostIds);

  function isCatalogLoading() {
    if (entry || selection === null || selection === "default") return false;
    if (registryStatus === "loading") return true;
    // A refresh can keep serving the last complete catalog.
    const loadedHosts = pluginRegistry.getLoadedHosts();
    return hostIds.some((serverId) => {
      const connectionStatus = connectionStatuses.get(serverId);
      const canLoad = connectionStatus !== "offline" && connectionStatus !== "error";
      return (
        canLoad &&
        !loadedHosts.has(serverId) &&
        pluginRegistry.getCatalogStatus(serverId) === "loading"
      );
    });
  }

  const loading = useSyncExternalStore(
    pluginRegistry.subscribe,
    isCatalogLoading,
    isCatalogLoading,
  );
  return { views, entry, loading };
}
