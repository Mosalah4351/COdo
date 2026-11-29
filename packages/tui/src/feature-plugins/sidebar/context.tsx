import type { AssistantMessage } from "@codo-ai/sdk/v2"
import type { TuiPlugin, TuiPluginApi } from "@codo-ai/plugin/tui"
import type { BuiltinTuiPlugin } from "../builtins"
import { createMemo } from "solid-js"
import { RtlText } from "../../component/rtl-text"

const id = "internal:sidebar-context"

const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
})

function View(props: { api: TuiPluginApi; session_id: string }) {
  const theme = () => props.api.theme.current
  const msg = createMemo(() => props.api.state.session.messages(props.session_id))
  const session = createMemo(() => props.api.state.session.get(props.session_id))
  const cost = createMemo(() => session()?.cost ?? 0)

  const state = createMemo(() => {
    const last = msg().findLast((item): item is AssistantMessage => item.role === "assistant" && item.tokens.output > 0)
    if (!last) {
      return {
        tokens: 0,
        percent: null,
        throughput: null,
      }
    }

    const tokens =
      last.tokens.input + last.tokens.output + last.tokens.reasoning + last.tokens.cache.read + last.tokens.cache.write
    const model = props.api.state.provider.find((item) => item.id === last.providerID)?.models[last.modelID]
    
    // Calculate throughput (tokens per second)
    const duration = last.time.completed ? (last.time.completed - last.time.created) / 1000 : 0
    const throughput = duration > 0 ? Math.round(last.tokens.output / duration) : null

    return {
      tokens,
      percent: model?.limit.context ? Math.round((tokens / model.limit.context) * 100) : null,
      throughput,
    }
  })

  return (
    <box>
      <RtlText fg={theme().text}>
        <span style={{ fg: theme().primary }}>▸ CONTEXT</span>
      </RtlText>
      <RtlText fg={theme().primary} wrapMode="none">
        {"▰".repeat(Math.round((state().percent ?? 0) / 10)) + "▱".repeat(10 - Math.round((state().percent ?? 0) / 10))}
        <span style={{ fg: theme().textMuted }}> {state().percent ?? 0}%</span>
      </RtlText>
      <RtlText fg={theme().textMuted}>{state().tokens.toLocaleString()} tokens</RtlText>
      {state().throughput !== null && <RtlText fg={theme().textMuted}>{state().throughput} t/s</RtlText>}
      <RtlText fg={theme().textMuted}>{money.format(cost())} spent</RtlText>
    </box>
  )
}

const tui: TuiPlugin = async (api) => {
  api.slots.register({
    order: 100,
    slots: {
      sidebar_content(_ctx, props) {
        return <View api={api} session_id={props.session_id} />
      },
    },
  })
}

const plugin: BuiltinTuiPlugin = {
  id,
  tui,
}

export default plugin
