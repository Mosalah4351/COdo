import { Button } from "@opencode/ui/button"
import { useDialog } from "@opencode/ui/context/dialog"
import { Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitleGroup } from "@opencode/ui/dialog"
import { Field } from "@opencode/ui/field"
import { TextInput } from "@opencode/ui/text-input"
import { createSignal, Show } from "solid-js"
import { useLanguage } from "@/runtime/i18n/language"
import { authTokenFromCredentials } from "@/runtime/server/api"
import { useServerSDK } from "@/runtime/server/client"
import { useServer } from "@/runtime/server/current"
import { ServerConnection } from "@/runtime/server/registry"
import { formatServerError } from "@/runtime/server/errors"
import { showToast } from "@/shell/notifications/toast"

/** Providers are keyed by id in the config file, so the name becomes a lowercase slug. */
export function customProviderID(name: string) {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
}

/** Model ids are typed one per line, or separated by commas or spaces. */
export function customProviderModels(value: string) {
  return [
    ...new Set(
      value
        .split(/[\s,]+/)
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  ]
}

// A custom provider is an OpenAI-compatible endpoint written to the global config; its key goes through the same
// credential route as every other provider, so the config file never holds a secret.
export function DialogCustomProvider(props: { directory?: string; onAdded?: () => void }) {
  const dialog = useDialog()
  const language = useLanguage()
  const sdk = useServerSDK()
  const server = useServer()
  const [name, setName] = createSignal("")
  const [baseURL, setBaseURL] = createSignal("")
  const [models, setModels] = createSignal("")
  const [key, setKey] = createSignal("")
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal<string>()

  const save = async () => {
    if (busy()) return

    const id = customProviderID(name())
    const ids = customProviderModels(models())

    if (!id) return setError(language.t("settings.providers.custom.error.name"))
    if (!/^https?:\/\/\S+$/i.test(baseURL().trim()))
      return setError(language.t("settings.providers.custom.error.baseURL"))
    if (ids.length === 0) return setError(language.t("settings.providers.custom.error.models"))

    setBusy(true)
    setError(undefined)

    try {
      const apiKey = key().trim()

      // The key is stored before the provider entry exists, so the provider loads with its credential already in place.
      if (apiKey) await sdk.api.credential.create({ integrationID: id, value: { type: "key", key: apiKey } })

      // The generated client's payload schema drops fields it does not know yet, so the patch goes over the wire as
      // plain JSON to the same route. That route authenticates with the server's password, not with a browser cookie,
      // so the request carries the same Authorization header every other call makes. Swap back to
      // sdk.api.experimental.config.update once that schema carries `providers`.
      const headers: Record<string, string> = { "content-type": "application/json" }
      const conn =
        (server as unknown as { server?: never }).server ??
        (server as unknown as { ctx?: { sdk?: { server?: never } } }).ctx?.sdk?.server ??
        (server as unknown as { ctx?: { server?: never } }).ctx?.server
      const http = conn ? ServerConnection.http(conn) : undefined
      if (http?.password) headers.Authorization = `Basic ${authTokenFromCredentials({ password: http.password })}`
      // The route takes the whole config, not a fragment, so the entry is merged into what is there now.
      const current = await fetch("/api/config", { headers })
      const body = current.ok ? await current.json() : undefined
      const config = body?.data ?? body ?? {}
      const saved = await fetch("/api/experimental/config", {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          ...config,
          providers: { ...(config.providers ?? {}), [id]: { name: name().trim(), baseURL: baseURL().trim(), models: ids } },
        }),
      })

      if (!saved.ok) throw new Error(`Saving the provider failed (${saved.status})`)

      showToast({
        variant: "success",
        icon: "circle-check",
        title: language.t("settings.providers.custom.saved.title", { provider: name().trim() }),
        description: language.t("settings.providers.custom.saved.description"),
      })
      dialog.close()
      props.onAdded?.()
    } catch (cause) {
      setError(formatServerError(cause, language.t))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog size="large" fit>
      <DialogHeader hideClose>
        <DialogTitleGroup
          title={language.t("settings.providers.custom.title")}
          description={language.t("settings.providers.custom.dialogDescription")}
        />
      </DialogHeader>
      <DialogBody>
        <div class="flex flex-col gap-4">
          <Field>
            <Field.Label>{language.t("settings.providers.custom.field.name")}</Field.Label>
            <TextInput
              class="!w-full"
              value={name()}
              autocomplete="off"
              spellcheck={false}
              placeholder={language.t("settings.providers.custom.field.namePlaceholder")}
              onInput={(event) => setName(event.currentTarget.value)}
            />
          </Field>
          <Field>
            <Field.Label>{language.t("settings.providers.custom.field.baseURL")}</Field.Label>
            <TextInput
              class="!w-full"
              value={baseURL()}
              autocomplete="off"
              spellcheck={false}
              placeholder="https://api.example.com/v1"
              onInput={(event) => setBaseURL(event.currentTarget.value)}
            />
          </Field>
          <Field>
            <Field.Label>{language.t("settings.providers.custom.field.models")}</Field.Label>
            <Field.Prefix>{language.t("settings.providers.custom.field.modelsHint")}</Field.Prefix>
            <TextInput
              class="!w-full"
              value={models()}
              autocomplete="off"
              spellcheck={false}
              placeholder="gpt-4o-mini, llama-3.3-70b"
              onInput={(event) => setModels(event.currentTarget.value)}
            />
          </Field>
          <Field>
            <Field.Label>{language.t("settings.providers.custom.field.key")}</Field.Label>
            <Field.Prefix>{language.t("settings.providers.custom.field.keyHint")}</Field.Prefix>
            <TextInput
              class="!w-full"
              type="password"
              value={key()}
              autocomplete="off"
              spellcheck={false}
              onInput={(event) => setKey(event.currentTarget.value)}
            />
          </Field>
          <Show when={error()}>
            {(message) => <p class="text-11-regular text-[var(--v2-state-fg-warning)]">{message()}</p>}
          </Show>
        </div>
      </DialogBody>
      <DialogFooter>
        <Button variant="ghost" disabled={busy()} onClick={() => dialog.close()}>
          {language.t("common.cancel")}
        </Button>
        <Button disabled={busy()} onClick={() => void save()}>
          {busy()
            ? language.t("settings.providers.custom.saving")
            : language.t("settings.providers.custom.submit")}
        </Button>
      </DialogFooter>
    </Dialog>
  )
}
