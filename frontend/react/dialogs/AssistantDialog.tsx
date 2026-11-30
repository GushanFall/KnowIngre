import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { conversationPayload } from "../api";
import { useChat } from "../chat";
import { useData, useKitchen } from "../data";
import { errorMessage } from "../feedback";
import { Modal } from "../components/Modal";
import { Icon } from "../components/Icon";
import type { ChatTurn } from "../types";
export default function AssistantDialog() {
  const data = useData();
  const { state, actions } = useKitchen();
  const { turns, updateTurns } = useChat(state.familyId);
  const [input, setInput] = useState("");
  const [inventory, setInventory] = useState(true);
  const [busy, setBusy] = useState(false);
  const active = useRef<{ id: string; controller: AbortController } | null>(
    null,
  );
  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const patchTurn = useCallback(
    (id: string, patch: Partial<ChatTurn>) => {
      updateTurns((previous) =>
        previous.map((turn) => (turn.id === id ? { ...turn, ...patch } : turn)),
      );
    },
    [updateTurns],
  );
  const stop = useCallback(() => {
    const request = active.current;
    if (!request) return;
    active.current = null;
    request.controller.abort();
    patchTurn(request.id, { status: "aborted" });
  }, [patchTurn]);
  useEffect(() => stop, [stop]);
  useLayoutEffect(() => {
    if (stickToBottom.current && scroller.current) {
      scroller.current.scrollTop = scroller.current.scrollHeight;
    }
  }, [turns]);
  async function send(value: string, retry?: ChatTurn) {
    const question = value.trim();
    if (!question || active.current || state.scopeInvalid) return;
    const useInventory = retry?.useInventory ?? inventory;
    const id =
      retry?.id ?? crypto.getRandomValues(new Uint32Array(4)).join("-");
    const controller = new AbortController();
    active.current = { id, controller };
    setBusy(true);
    if (retry) {
      patchTurn(id, { answer: "", status: "streaming", error: undefined });
    } else {
      setInput("");
      updateTurns((previous) => [
        ...previous,
        { id, question, useInventory, answer: "", status: "streaming" },
      ]);
    }
    const context = retry
      ? turns.slice(
          0,
          turns.findIndex((turn) => turn.id === id),
        )
      : turns;
    try {
      const answer = await actions.stream(
        "/api/ai/kitchen-assistant",
        {
          message: question,
          useInventory,
          conversation: conversationPayload(context),
        },
        controller.signal,
        (partial) => {
          if (!controller.signal.aborted) patchTurn(id, { answer: partial });
        },
      );
      if (!controller.signal.aborted)
        patchTurn(id, { answer, status: "completed" });
    } catch (error) {
      if (!controller.signal.aborted)
        patchTurn(id, { status: "error", error: errorMessage(error) });
    } finally {
      if (active.current?.controller === controller) {
        active.current = null;
        setBusy(false);
      }
    }
  }
  return (
    <Modal
      title="厨房灵感"
      onClose={() => {
        stop();
        actions.close();
      }}
      className="assistant-overlay"
      contentClassName="assistant-modal"
    >
      <div className="kitchen-context-bar">
        <label>
          <input
            type="checkbox"
            checked={inventory}
            disabled={busy}
            onChange={(event) => setInventory(event.target.checked)}
          />
          结合手头库存推荐
        </label>
        <span>
          {state.scope === "family" ? "家庭" : "个人"}厨房 ·{" "}
          {inventory ? `已参考 ${data.inventory.length} 种库存` : "仅自由问答"}
        </span>
      </div>
      <div
        className="kitchen-messages"
        aria-live="polite"
        ref={scroller}
        onScroll={(event) => {
          const list = event.currentTarget;
          stickToBottom.current =
            list.scrollHeight - list.clientHeight - list.scrollTop <= 24;
        }}
      >
        {!turns.length ? (
          <div className="kitchen-welcome">
            <Icon name="sparkle" className="icon-lg" />
            <strong>今天拿不定主意？随便问问</strong>
            <p>
              可以问“冰箱里这些能做什么”，也可以聊某样食材的做法、搭配或火候。
            </p>
          </div>
        ) : (
          turns.map((turn) => (
            <Fragment key={turn.id}>
              <article className="kitchen-message kitchen-message--user">
                <div className="kitchen-message-label">你</div>
                <div className="kitchen-message-bubble">
                  <MessageText text={turn.question} />
                </div>
              </article>
              <article className="kitchen-message kitchen-message--assistant">
                <div className="kitchen-message-label">厨房灵感</div>
                <div className="kitchen-message-bubble">
                  {turn.answer ? <MessageText text={turn.answer} /> : null}
                  {turn.status === "streaming" && !turn.answer
                    ? "正在思考…"
                    : null}
                  {turn.status === "error" || turn.status === "aborted" ? (
                    <div>
                      <p role="status">
                        {turn.status === "aborted"
                          ? "已停止回答。"
                          : turn.error}
                      </p>
                      <button
                        type="button"
                        className="btn btn-xs"
                        disabled={busy || state.scopeInvalid}
                        onClick={() => void send(turn.question, turn)}
                      >
                        重新问一次
                      </button>
                    </div>
                  ) : null}
                </div>
              </article>
            </Fragment>
          ))
        )}
      </div>
      <div className="kitchen-composer-area">
        <div className="kitchen-quick-prompts">
          {[
            "看看家里现有食材能做什么？",
            "冰箱快见底了，有啥简单下饭菜？",
            "推荐一道没做过的快手菜",
          ].map((prompt) => (
            <button
              key={prompt}
              disabled={busy || state.scopeInvalid}
              onClick={() => void send(prompt)}
            >
              {prompt}
            </button>
          ))}
        </div>
        <form
          className="kitchen-composer"
          onSubmit={(event) => {
            event.preventDefault();
            void send(input);
          }}
        >
          <label htmlFor="kitchen-input" className="sr-only">
            向厨房灵感提问
          </label>
          <textarea
            id="kitchen-input"
            rows={2}
            maxLength={1200}
            value={input}
            placeholder="聊聊手头食材、想吃的口味或做法…"
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                void send(input);
              }
            }}
          />
          <button
            type="submit"
            className="btn btn-primary"
            disabled={busy || state.scopeInvalid || !input.trim()}
          >
            {busy ? "回答中…" : "发送"}
          </button>
        </form>
        <div className="assistant-toolbar">
          <span>Enter 发送 · Shift + Enter 换行</span>
          <button
            className="filter-reset"
            disabled={busy}
            onClick={() => updateTurns(() => [])}
          >
            清空对话
          </button>
        </div>
      </div>
    </Modal>
  );
}
function MessageText({ text }: { text: string }) {
  return (
    <>
      {text.split("\n").map((line, index) => (
        <div key={index}>
          {line
            .replace(/^\s*#{1,3}\s+/, "")
            .split(/(\*\*[^*]+\*\*)/)
            .map((piece, part) =>
              piece.startsWith("**") && piece.endsWith("**") ? (
                <strong key={part}>{piece.slice(2, -2)}</strong>
              ) : (
                piece
              ),
            ) || "\u00a0"}
        </div>
      ))}
    </>
  );
}
