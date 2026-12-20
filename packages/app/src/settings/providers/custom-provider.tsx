import { Button } from "@opencode/ui/button"
import { useDialog } from "@opencode/ui/context/dialog"
import { Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitleGroup } from "@opencode/ui/dialog"
import { Field } from "@opencode/ui/field"
import { TextInput } from "@opencode/ui/text-input"
import { createSignal, For, Show } from "solid-js"
import { useLanguage } from "@/runtime/i18n/language"
import { authTokenFromCredentials } from "@/runtime/server/api"
import { useServer } from "@/runtime/server/current"
import { useServerSDK } from "@/runtime/server/client"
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
  const [models, setModels] = createSignal<string[]>([])
  const [draft, setDraft] = createSignal("")
  const [key, setKey] = createSignal("")
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal<string>()

  // Each model is added on its own and can be taken off on its own, so nothing depends on how a typed line is split.
  const addModel = () => {
    const model = draft().trim()
    if (!model) return
    if (!models().includes(model)) setModels([...models(), model])
    setDraft("")
  }

  const removeModel = (model: string) => setModels(models().filter((item) => item !== model))

  const save = async () => {
    if (busy()) return

    const id = customProviderID(name())
    const ids = models()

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

      // The route edits the global config document as text, so it only adds this provider entry and leaves every other
      // key, comment and ordering in the file alone. It authenticates with the server's password rather than a browser
      // cookie, so the request carries the same Authorization header every other call makes.
      const headers: Record<string, string> = { "content-type": "application/json" }
      const http = ServerConnection.http(server.conn)
      if (http?.password) headers.Authorization = `Basic ${authTokenFromCredentials({ password: http.password })}`
      const saved = await fetch("/api/experimental/config", {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          providers: {
            [id]: {
              name: name().trim(),
              package: "@opencode/ai/providers/openai-compatible",
              settings: { baseURL: baseURL().trim() },
              models: Object.fromEntries(ids.map((model) => [model, { name: model }])),
            },
          },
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
        <div class="flex flex-col gap-6 py-1">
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
            <div class="flex items-center gap-2">
              <TextInput
                class="!w-full"
                value={draft()}
                autocomplete="off"
                spellcheck={false}
                placeholder="gpt-4o-mini"
                onInput={(event) => setDraft(event.currentTarget.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Enter") return
                  event.preventDefault()
                  addModel()
                }}
              />
              <Button variant="ghost" disabled={!draft().trim()} onClick={addModel}>
                {language.t("settings.providers.custom.field.modelsAdd")}
              </Button>
            </div>
            <Show
              when={models().length > 0}
              fallback={
                <p class="text-12-regular text-[var(--v2-text-text-faint)]">
                  {language.t("settings.providers.custom.field.modelsEmpty")}
                </p>
              }
            >
              <ul class="mt-1 flex flex-col gap-1.5">
                <For each={models()}>
                  {(model) => (
                    <li class="flex items-center justify-between rounded-md border border-[var(--v2-border-border-base)] px-2.5 py-1.5">
                      <span class="text-12-regular">{model}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${model}`}
                        class="text-[var(--v2-text-text-faint)] hover:text-[var(--v2-text-text-base)]"
                        onClick={() => removeModel(model)}
                      >
                        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                          <path d="M4.25 11.75L11.75 4.25" stroke="currentColor" />
                          <path d="M11.75 11.75L4.25 4.25" stroke="currentColor" />
                        </svg>
                      </button>
                    </li>
                  )}
                </For>
              </ul>
            </Show>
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
