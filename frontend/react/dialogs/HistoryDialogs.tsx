import { useEffect, useState } from "react";
import { useData, useKitchen } from "../data";
import { errorMessage, useFeedback } from "../feedback";
import type { HistoryEntry } from "../types";
import { localDateTime } from "../utils";
import { Modal } from "../components/Modal";
import { AsyncButton, EmptyState, ErrorNotice } from "../components/Controls";
import { Icon } from "../components/Icon";
export function HistoryEntryDialog({ entry }: { entry?: HistoryEntry }) {
  const data = useData();
  const { actions } = useKitchen();
  const { notify, confirm } = useFeedback();
  const [name, setName] = useState(entry?.recipeName || "");
  const [time, setTime] = useState(localDateTime(entry?.cookedAt));
  const [notes, setNotes] = useState(entry?.notes || "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const selected = data.recipes.find((recipe) => recipe.name === name.trim());
  async function close() {
    if (busy) return;
    if (
      !dirty ||
      (await confirm({
        title: "放弃修改",
        message: "有未保存的做菜记录，确定放弃吗？",
        confirmText: "放弃",
      }))
    )
      actions.close();
  }
  async function save() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await actions.write(
        entry ? `/api/history/${entry.id}` : "/api/history",
        entry ? "PATCH" : "POST",
        {
          recipeId: selected?.id || "",
          recipeName: name.trim(),
          cookedAt: new Date(time).toISOString(),
          notes: notes.trim(),
        },
      );
      actions.close();
      notify("做菜记录已保存", "success");
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={entry ? "编辑做菜记录" : "补记一次下厨"}
      onClose={() => void close()}
      contentClassName="history-entry-modal"
      footer={
        <>
          <button className="btn" disabled={busy} onClick={() => void close()}>
            取消
          </button>
          <button
            form="history-entry-form"
            className="btn btn-primary"
            type="submit"
            disabled={busy}
          >
            {busy ? "保存中…" : "保存记录"}
          </button>
        </>
      }
    >
      <p className="history-entry-subtitle">
        仅补充或修改下厨记录，不会变动当前库存。
      </p>
      <form
        id="history-entry-form"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <fieldset disabled={busy} className="form-fields">
          <div className="form-group">
            <label htmlFor="history-name">菜名</label>
            <input
              id="history-name"
              list="history-recipes"
              maxLength={100}
              required
              disabled={!!entry}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setDirty(true);
              }}
            />
            <datalist id="history-recipes">
              {data.recipes.map((recipe) => (
                <option value={recipe.name} key={recipe.id} />
              ))}
            </datalist>
            {selected ? (
              <p className="text-sm text-muted">已关联菜谱：{selected.name}</p>
            ) : (
              <p className="text-sm text-muted">
                直接填菜名就行，不一定要先建菜谱。
              </p>
            )}
          </div>
          <div className="form-group">
            <label htmlFor="history-time">烹饪时间</label>
            <input
              id="history-time"
              type="datetime-local"
              required
              value={time}
              onChange={(event) => {
                setTime(event.target.value);
                setDirty(true);
              }}
            />
          </div>
          <div className="form-group">
            <label htmlFor="history-notes">备注</label>
            <textarea
              id="history-notes"
              rows={4}
              maxLength={1000}
              placeholder="写两句口味评价、火候或下次改进点…"
              value={notes}
              onChange={(event) => {
                setNotes(event.target.value);
                setDirty(true);
              }}
            />
          </div>
        </fieldset>
      </form>
      {error ? <ErrorNotice message={error} /> : null}
    </Modal>
  );
}
interface HistoryDraft {
  entry: HistoryEntry;
  time: string;
  notes: string;
}
interface HistoryPage {
  items: HistoryEntry[];
  total: number;
  page: number;
  totalPages: number;
}
export function HistoryRecordsDialog() {
  const { actions } = useKitchen();
  const { confirm } = useFeedback();
  const [filters, setFilters] = useState({ query: "", from: "", to: "" });
  const [applied, setApplied] = useState(filters);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [sort, setSort] = useState("newest");
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<HistoryPage | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState<HistoryDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  async function mayDiscard() {
    if (saving) return false;
    if (
      !draft ||
      (draft.time === localDateTime(draft.entry.cookedAt) &&
        draft.notes === draft.entry.notes)
    )
      return true;
    return confirm({
      title: "放弃修改",
      message: "这条做菜记录有未保存的修改，确定放弃吗？",
      confirmText: "放弃",
    });
  }
  async function leaveEdit(next?: () => void) {
    if (!(await mayDiscard())) return;
    setDraft(null);
    setSaveError("");
    next?.();
  }
  async function save(draft: HistoryDraft) {
    if (saving) return;
    setSaving(true);
    setSaveError("");
    try {
      await actions.write(`/api/history/${draft.entry.id}`, "PATCH", {
        cookedAt: new Date(draft.time).toISOString(),
        notes: draft.notes,
      });
      setDraft(null);
      setRevision((value) => value + 1);
    } catch (error) {
      setSaveError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  }
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    const params = new URLSearchParams({
      view: "records",
      page: String(page),
      pageSize: String(size),
      sort,
      q: applied.query,
    });
    if (applied.from)
      params.set("from", new Date(`${applied.from}T00:00:00`).toISOString());
    if (applied.to)
      params.set("to", new Date(`${applied.to}T23:59:59.999`).toISOString());
    actions
      .request<HistoryPage>("/api/history?" + params, {
        signal: controller.signal,
      })
      .then((value) => {
        if (!controller.signal.aborted) setResult(value);
      })
      .catch((error) => {
        if (!controller.signal.aborted) setError(errorMessage(error));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [applied, page, size, sort, revision, actions.request]);
  return (
    <Modal
      title="做菜记录"
      onClose={() => void leaveEdit(actions.close)}
      className="history-records-overlay"
      contentClassName="history-records-modal"
    >
      <form
        className="history-records-filters"
        onSubmit={(event) => {
          event.preventDefault();
          if (filters.from && filters.to && filters.from > filters.to) {
            setError("开始日期不能晚于结束日期");
            return;
          }
          void leaveEdit(() => {
            setApplied({ ...filters });
            setPage(1);
          });
        }}
      >
        <label className="history-records-search">
          <span>搜索菜名、备注或成员</span>
          <input
            value={filters.query}
            maxLength={100}
            onChange={(event) =>
              setFilters((previous) => ({
                ...previous,
                query: event.target.value,
              }))
            }
          />
        </label>
        <label>
          <span>开始日期</span>
          <input
            type="date"
            value={filters.from}
            onChange={(event) =>
              setFilters((previous) => ({
                ...previous,
                from: event.target.value,
              }))
            }
          />
        </label>
        <label>
          <span>结束日期</span>
          <input
            type="date"
            value={filters.to}
            onChange={(event) =>
              setFilters((previous) => ({
                ...previous,
                to: event.target.value,
              }))
            }
          />
        </label>
        <div className="history-records-filter-actions">
          <button className="btn btn-primary" type="submit">
            筛选
          </button>
          <button
            className="btn"
            type="button"
            onClick={() => {
              const empty = { query: "", from: "", to: "" };
              void leaveEdit(() => {
                setFilters(empty);
                setApplied(empty);
                setPage(1);
              });
            }}
          >
            重置
          </button>
        </div>
      </form>
      <div className="history-records-view-options">
        <span role="status">
          {loading ? "正在加载…" : `共 ${result?.total || 0} 条记录`}
        </span>
        <label>
          <span>排序</span>
          <select
            value={sort}
            onChange={(event) => {
              const sort = event.target.value;
              void leaveEdit(() => {
                setSort(sort);
                setPage(1);
              });
            }}
          >
            <option value="newest">最新在前</option>
            <option value="oldest">最早在前</option>
            <option value="name">按菜名</option>
          </select>
        </label>
        <label>
          <span>每页</span>
          <select
            value={size}
            onChange={(event) => {
              const size = Number(event.target.value);
              void leaveEdit(() => {
                setSize(size);
                setPage(1);
              });
            }}
          >
            {[10, 20, 50].map((size) => (
              <option key={size}>{size}</option>
            ))}
          </select>
        </label>
        <button
          className="btn"
          onClick={() =>
            void leaveEdit(() => actions.open({ kind: "history-entry" }))
          }
        >
          + 补记
        </button>
      </div>
      {error ? (
        <ErrorNotice message={error}>
          <button
            className="btn"
            onClick={() => setRevision((value) => value + 1)}
          >
            重新加载
          </button>
        </ErrorNotice>
      ) : null}
      <div className="history-records-list" aria-busy={loading}>
        {result?.items.map((item) => (
          <article className="history-record-row" key={item.id}>
            <div className="history-record-date">
              <strong>
                {new Date(item.cookedAt).toLocaleDateString("zh-CN")}
              </strong>
              <span>
                {new Date(item.cookedAt).toLocaleTimeString("zh-CN", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
            </div>
            <div className="history-record-main">
              <strong>{item.recipeName}</strong>
              <span>{item.username || "历史记录"}</span>
              {item.notes ? (
                <p className="history-record-note">{item.notes}</p>
              ) : null}
            </div>
            <div className="history-record-actions">
              <button
                className="btn-icon history-record-edit-button"
                aria-label={`编辑${item.recipeName}的时间和备注`}
                onClick={() =>
                  void leaveEdit(() => {
                    if (draft?.entry.id !== item.id) {
                      setDraft({
                        entry: item,
                        time: localDateTime(item.cookedAt),
                        notes: item.notes,
                      });
                    }
                  })
                }
              >
                <Icon name="edit" />
              </button>
              <AsyncButton
                className="btn-icon history-record-delete"
                aria-label={`删除${item.recipeName}的记录`}
                onClick={async () => {
                  if (!(await mayDiscard())) return;
                  if (
                    await confirm({
                      title: "删除做菜记录",
                      message:
                        "删除后不会恢复当时扣掉的库存，对应菜谱里的这次做菜日期也会一并去掉。",
                      confirmText: "删除",
                    })
                  ) {
                    setSaving(true);
                    try {
                      await actions.write(`/api/history/${item.id}`, "DELETE");
                      setDraft(null);
                      setSaveError("");
                      setRevision((value) => value + 1);
                    } finally {
                      setSaving(false);
                    }
                  }
                }}
              >
                <Icon name="trash" />
              </AsyncButton>
            </div>
            {draft?.entry.id === item.id ? (
              <HistoryEditForm
                draft={draft}
                busy={saving}
                error={saveError}
                onChange={setDraft}
                onSave={() => void save(draft)}
                onCancel={() => void leaveEdit()}
              />
            ) : null}
          </article>
        ))}
      </div>
      {!loading && !error && result && !result.items.length ? (
        <EmptyState
          title="没有找到记录"
          description="可以调整搜索词或日期范围再试试。"
        />
      ) : null}
      {result ? (
        <div className="history-records-pagination">
          <button
            className="btn"
            disabled={loading || result.page <= 1}
            onClick={() => void leaveEdit(() => setPage(result.page - 1))}
          >
            上一页
          </button>
          <span>
            第 {result.page} / {result.totalPages} 页
          </span>
          <button
            className="btn"
            disabled={loading || result.page >= result.totalPages}
            onClick={() => void leaveEdit(() => setPage(result.page + 1))}
          >
            下一页
          </button>
        </div>
      ) : null}
    </Modal>
  );
}
function HistoryEditForm({
  draft,
  busy,
  error,
  onChange,
  onSave,
  onCancel,
}: {
  draft: HistoryDraft;
  busy: boolean;
  error: string;
  onChange: (draft: HistoryDraft) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <form
      className="history-record-edit"
      onSubmit={(event) => {
        event.preventDefault();
        onSave();
      }}
    >
      <label>
        <span>烹饪时间</span>
        <input
          type="datetime-local"
          required
          disabled={busy}
          value={draft.time}
          onChange={(event) => onChange({ ...draft, time: event.target.value })}
        />
      </label>
      <label>
        <span>备注</span>
        <textarea
          maxLength={1000}
          disabled={busy}
          value={draft.notes}
          onChange={(event) =>
            onChange({ ...draft, notes: event.target.value })
          }
        />
      </label>
      <button className="btn btn-primary" type="submit" disabled={busy}>
        保存
      </button>
      <button className="btn" type="button" disabled={busy} onClick={onCancel}>
        取消
      </button>
      {error ? <ErrorNotice message={error} /> : null}
    </form>
  );
}
