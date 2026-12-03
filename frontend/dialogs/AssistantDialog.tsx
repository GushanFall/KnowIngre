import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { conversationPayload } from "../lib/api";
import { useChat } from "../state/chat";
import { useData, useKitchen } from "../state/data";
import { errorMessage } from "../state/feedback";
import { Modal } from "../components/Modal";
import { Icon } from "../components/Icon";
import type { ChatTurn } from "../types";

import {
  assistantQuestionKey,
  buildAssistantHints,
  normalizeAssistantQuestions,
} from "../lib/assistant-hints";

function readQuestions(key: string, fallback: string[] = []) {
  try {
    const stored = localStorage.getItem(key);
    return stored ? normalizeAssistantQuestions(JSON.parse(stored)) : fallback;
  } catch {
    return fallback;
  }
}

export default function AssistantDialog({ userId }: { userId: string }) {
  const data = useData();
  const { state, actions } = useKitchen();
  const { turns, updateTurns } = useChat(state.familyId);
  const questionKey = assistantQuestionKey(userId, state.familyId);
  const [recentQuestions, setRecentQuestions] = useState(() =>
    readQuestions(questionKey),
  );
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
  const hints = buildAssistantHints({
    inventory: data.inventory,
    recipes: data.recipes,
    history: data.history,
    todayMenu: data.todayMenu,
    recentQuestions,
    useInventory: inventory,
    now: new Date(),
  });

  async function send(value: string, retry?: ChatTurn) {
    const question = value.trim();
    if (!question || active.current || state.scopeInvalid) return;
    const useInventory = retry?.useInventory ?? inventory;
    const questions = normalizeAssistantQuestions([
      question,
      ...readQuestions(questionKey, recentQuestions),
    ]);
    setRecentQuestions(questions);
    try {
      localStorage.setItem(questionKey, JSON.stringify(questions));
    } catch {
      // Session state still provides hints when browser storage is unavailable.
    }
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
        <div className="kitchen-context-options">
          <button
            type="button"
            className="kitchen-inventory-toggle"
            aria-pressed={inventory}
            disabled={busy}
            onClick={() => setInventory((previous) => !previous)}
          >
            {inventory ? <Icon name="check" /> : null}
            结合手头库存推荐
          </button>
          <span>
            {state.scope === "family" ? "家庭" : "个人"}厨房 ·{" "}
            {inventory
              ? `已参考 ${data.inventory.length} 种库存`
              : "仅自由问答"}
          </span>
        </div>
        <button
          type="button"
          className="btn btn-sm assistant-clear"
          disabled={busy || !turns.length}
          onClick={() => {
            stickToBottom.current = true;
            updateTurns(() => []);
          }}
        >
          清空对话
        </button>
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
            <span className="kitchen-welcome-mark">
              <Icon name="sparkle" className="icon-lg" />
            </span>
            <h3>今天拿不定主意？聊聊看</h3>
            <p>聊聊手头食材、想吃的口味，或拿不准的做法。</p>
            <div className="kitchen-quick-prompts">
              {hints.cards.map(({ label, prompt }, index) => (
                <button
                  key={index}
                  type="button"
                  disabled={busy || state.scopeInvalid}
                  onClick={() => void send(prompt)}
                >
                  <span className="kitchen-prompt-label">{label}</span>
                  <span>{prompt}</span>
                </button>
              ))}
            </div>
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
            aria-describedby="kitchen-composer-hint"
            rows={2}
            maxLength={1200}
            value={input}
            placeholder={hints.placeholder}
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
          <div className="kitchen-composer-actions">
            <span id="kitchen-composer-hint">
              Enter 发送 · Shift + Enter 换行
            </span>
            <button
              type={busy ? "button" : "submit"}
              className={busy ? "btn assistant-stop" : "btn btn-primary"}
              disabled={!busy && (state.scopeInvalid || !input.trim())}
              onClick={
                busy
                  ? () => {
                      stop();
                      setBusy(false);
                    }
                  : undefined
              }
            >
              {busy ? "停止" : "发送"}
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
function inlineText(text: string) {
  return text
    .split(/(\*\*[^*]+\*\*)/)
    .map((piece, index) =>
      piece.startsWith("**") && piece.endsWith("**") ? (
        <strong key={index}>{piece.slice(2, -2)}</strong>
      ) : (
        piece
      ),
    );
}

type MessageBlock =
  | { kind: "heading" | "paragraph"; text: string }
  | { kind: "ul" | "ol"; items: string[]; start?: number };

function MessageText({ text }: { text: string }) {
  const blocks: MessageBlock[] = [];
  let list: Extract<MessageBlock, { items: string[] }> | undefined;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const bullet = /^[-*+]\s+(.+)/.exec(line);
    const numbered = /^(\d+)(?:[.)]\s+|、\s*)(.+)/.exec(line);
    const item = numbered?.[2] ?? bullet?.[1];
    if (item) {
      const kind = numbered ? "ol" : "ul";
      if (list?.kind !== kind) {
        list = {
          kind,
          items: [],
          start: numbered ? Number(numbered[1]) : undefined,
        };
        blocks.push(list);
      }
      list.items.push(item);
      continue;
    }
    list = undefined;
    const heading = /^#{1,6}\s+(.+)/.exec(line);
    if (line)
      blocks.push({
        kind: heading ? "heading" : "paragraph",
        text: heading?.[1] ?? line,
      });
  }
  return blocks.map((block, index) => {
    if ("items" in block) {
      const Tag = block.kind;
      return (
        <Tag key={index} start={block.start}>
          {block.items.map((item, itemIndex) => (
            <li key={itemIndex}>{inlineText(item)}</li>
          ))}
        </Tag>
      );
    }
    const Tag = block.kind === "heading" ? "h4" : "p";
    return <Tag key={index}>{inlineText(block.text)}</Tag>;
  });
}
