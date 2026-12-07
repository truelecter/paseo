import { Text } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsRow, SettingsSection, SettingsSelect } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { useSidebarViewCatalog } from "./catalog";
import { useSidebarViewSelection } from "./selection";

export function SidebarViewPicker() {
  const { t } = useTranslation();
  const { state, reload, setSelection, pending, error } = useSidebarViewSelection();
  const { entry, loading, views } = useSidebarViewCatalog(
    state.status === "ready" ? state.selection : null,
  );
  let content;
  if (state.status === "loading") {
    content = (
      <SettingsRow label={t("settings.appearance.sidebar.view.label")}>
        <Text style={styles.message}>{t("common.loading")}</Text>
      </SettingsRow>
    );
  } else if (state.status === "error") {
    content = (
      <SettingsRow
        label={t("settings.appearance.sidebar.view.label")}
        hint={t("sidebar.view.readFailed")}
      >
        <Button onPress={reload}>{t("common.actions.retry")}</Button>
      </SettingsRow>
    );
  } else {
    const unavailable = state.selection !== "default" && !entry && !loading;
    const value = unavailable ? "default" : state.selection;
    let hint: string | undefined;
    if (unavailable) hint = t("settings.appearance.sidebar.view.unavailable");
    if (error) hint = error.message;
    const options = [
      { value: "default", label: t("settings.appearance.sidebar.view.default") },
      ...views.map((view) => ({ value: view.id, label: view.title })),
    ];
    if (loading) options.push({ value: state.selection, label: t("common.loading") });
    content = (
      <SettingsSelect
        label={t("settings.appearance.sidebar.view.label")}
        value={value}
        options={options}
        onValueChange={setSelection}
        disabled={pending}
        hint={hint}
      />
    );
  }
  return (
    <SettingsSection title={t("settings.appearance.sidebar.view.title")}>
      <SettingsCard>{content}</SettingsCard>
    </SettingsSection>
  );
}
const styles = StyleSheet.create((theme) => ({ message: { color: theme.colors.foregroundMuted } }));
