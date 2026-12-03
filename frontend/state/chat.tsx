import {
  createContext,
  use,
  useCallback,
  useState,
  type ReactNode,
} from "react";
import type { ChatTurn } from "../types";
interface ChatContextValue {
  sessions: Record<string, ChatTurn[] | undefined>;
  update: (key: string, update: (turns: ChatTurn[]) => ChatTurn[]) => void;
}
const ChatContext = createContext<ChatContextValue | null>(null);
export function ChatProvider({ children }: { children: ReactNode }) {
  const [sessions, setSessions] = useState<ChatContextValue["sessions"]>({});
  const update = useCallback<ChatContextValue["update"]>((key, update) => {
    setSessions((previous) => ({
      ...previous,
      [key]: update(previous[key] ?? []),
    }));
  }, []);
  return <ChatContext value={{ sessions, update }}>{children}</ChatContext>;
}
const emptyTurns: ChatTurn[] = [];
export function useChat(familyId: string | null) {
  const value = use(ChatContext);
  if (!value) throw new Error("ChatProvider missing");
  const { sessions, update } = value;
  const key = familyId === null ? "personal" : `family:${familyId}`;
  const updateTurns = useCallback(
    (change: (turns: ChatTurn[]) => ChatTurn[]) => update(key, change),
    [key, update],
  );
  return { turns: sessions[key] ?? emptyTurns, updateTurns };
}
