import { Component, Show, createSignal, onMount } from "solid-js"
import { Switch } from "@opencode/ui/switch"
import { useLanguage } from "@/runtime/i18n/language"
import { useGlobal } from "@/runtime/server/runtime"
import { ServerConnection, useServers } from "@/runtime/server/registry"
import { SettingsRow } from "@/settings/row"

/**
 * The web's switch for the anonymous ping. It reads the same answer the terminal reads and writes it back through the
 * server, so a machine turned off here is off in the terminal too.
 */
export const TelemetrySetting: Component = () => {
  const language = useLanguage()
  const global = useGlobal()
  const servers = useServers()
  // Settings renders outside a server provider, so the client is resolved from the connection itself.
  const sdk = () => {
    const conn = servers.list[0]
    return conn ? global.serverCtx(ServerConnection.key(conn))?.sdk : undefined
  }
  const [enabled, setEnabled] = createSignal<boolean | undefined>(undefined)
  const [decided, setDecided] = createSignal(false)

  onMount(() => {
    void sdk()
      ?.api.telemetry.status()
      .then((status) => {
        setEnabled(status.enabled)
        setDecided(status.decided)
      })
      .catch(() => setEnabled(undefined))
  })

  const change = (checked: boolean) => {
    setEnabled(checked)
    setDecided(true)
    void sdk()
      ?.api.telemetry.consent({ enabled: checked })
      .then((status) => setEnabled(status.enabled))
      .catch(() => setEnabled(undefined))
  }

  return (
    <Show when={enabled() !== undefined}>
      <SettingsRow
        title={language.t("settings.telemetry.title")}
        description={
          decided() ? language.t("settings.telemetry.description") : language.t("settings.telemetry.unanswered")
        }
      >
        <div data-action="settings-telemetry">
          <Switch checked={enabled() === true} onChange={change} />
        </div>
      </SettingsRow>
    </Show>
  )
}
