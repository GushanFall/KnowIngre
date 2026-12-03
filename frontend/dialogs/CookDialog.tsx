import { useCallback, useEffect, useId, useRef, useState } from "react";
import { refreshErrorMessage, useData, useKitchen } from "../state/data";
import type { CookItem, CookPlan, CookSelection, KitchenData } from "../types";
import { errorMessage, useFeedback } from "../state/feedback";
import {
  cookDrafts,
  cookDeductions,
  cookStockNotices,
  type CookDraft,
} from "../lib/cooking";
import { Select } from "../components/Select";
import { Modal } from "../components/Modal";
import { Icon } from "../components/Icon";
import { ErrorNotice } from "../components/Controls";
import { DelayedFallback } from "../components/DelayedFallback";
import { RecipePhotoPicker } from "../components/RecipePhotos";
import { compressRecipeImage } from "../lib/image-compress";
import { recipePhotosPath, uploadRecipePhoto } from "../lib/recipe-photos";
export default function CookDialog({
  selection,
}: {
  selection: CookSelection;
}) {
  const data = useData();
  const { state, actions } = useKitchen();
  const { notify } = useFeedback();
  const [initial] = useState(data);
  const initialPlan =
    selection.kind === "menu" ? selection.initialPlan : undefined;
  const [plan, setPlan] = useState<CookPlan | null>(initialPlan ?? null);
  const [ids, setIds] = useState(() =>
    selection.kind === "menu" ? [...initial.todayMenu] : [selection.recipeId],
  );
  const [drafts, setDrafts] = useState<Record<string, CookDraft>>(() =>
    initialPlan ? cookDrafts(initialPlan.items) : {},
  );
  const [notes, setNotes] = useState("");
  const [photo, setPhoto] = useState<{ blob: Blob; preview: string }>();
  const [compressingPhoto, setCompressingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState("");
  useEffect(
    () => () => {
      if (photo) URL.revokeObjectURL(photo.preview);
    },
    [photo],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [needsPreview, setNeedsPreview] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const lock = useRef(false);
  const endpoint =
    selection.kind === "menu"
      ? "/api/cook-batch"
      : `/api/cook/${selection.recipeId}`;
  const load = useCallback(
    async (latest: KitchenData, previous: Record<string, CookDraft> = {}) => {
      controller.current?.abort();
      const abort = new AbortController();
      controller.current = abort;
      const recipeIds =
        selection.kind === "menu"
          ? [...latest.todayMenu]
          : [selection.recipeId];
      if (!recipeIds.length) {
        actions.close();
        notify("今天的菜单已经全部记好啦", "info");
        return;
      }
      const result = await actions.request<CookPlan>(endpoint + "/preview", {
        method: "POST",
        body: selection.kind === "menu" ? { recipeIds } : {},
        signal: abort.signal,
      });
      if (abort.signal.aborted) return;
      setPlan(result);
      setIds(recipeIds);
      setDrafts(cookDrafts(result.items, previous));
      setNeedsPreview(false);
      setError("");
    },
    [selection, endpoint, actions, notify],
  );
  useEffect(() => {
    if (!initialPlan)
      void load(initial).catch((error) => {
        if (!(error instanceof Error && error.name === "AbortError"))
          setError(errorMessage(error));
      });
    return () => controller.current?.abort();
  }, [load, initial, initialPlan]);
  async function run(task: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError"))
        setError(errorMessage(error));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function recalculate() {
    await run(async () => {
      const latest = await actions.reload().catch(() => null);
      if (latest) await load(latest, drafts);
    });
  }
  async function saveConversion(item: CookItem, factor: number) {
    await run(async () => {
      if (needsPreview || state.scopeInvalid) return;
      try {
        await actions.request("/api/unit-conversions", {
          method: "POST",
          body: {
            ingredientName: item.conversionIngredientName || item.name,
            fromUnit: item.conversionPrompt!.fromUnit,
            toUnit: item.conversionPrompt!.toUnit,
            factor,
          },
        });
      } catch (error) {
        throw new Error(`换算保存失败：${errorMessage(error)}`);
      }
      setNeedsPreview(true);
      const latest = await actions.reload("after-write").catch(() => null);
      if (!latest) return;
      try {
        await load(latest, drafts);
      } catch (error) {
        throw new Error(
          `换算规则已记住，但没能刷新扣减预览：${errorMessage(error)}`,
        );
      }
      notify("已记住单位换算", "success");
    });
  }
  function preparePhoto(file: File) {
    void run(async () => {
      setCompressingPhoto(true);
      setPhotoError("");
      try {
        const blob = await compressRecipeImage(file);
        setPhoto({ blob, preview: URL.createObjectURL(blob) });
      } catch (error) {
        setPhotoError(errorMessage(error));
      } finally {
        setCompressingPhoto(false);
      }
    });
  }
  async function submit() {
    await run(async () => {
      if (!plan || needsPreview || state.scopeInvalid) return;
      const deductions = cookDeductions(plan.items, drafts);
      try {
        await actions.write(endpoint, "POST", {
          ...(selection.kind === "menu" ? { recipeIds: ids } : {}),
          snapshot: plan.snapshot,
          deductions,
          notes: notes.trim(),
        });
      } catch (error) {
        throw new Error(`做菜记录保存失败：${errorMessage(error)}`);
      }
      let photoFailed = false;
      if (selection.kind === "single" && photo) {
        try {
          const uploaded = await uploadRecipePhoto(photo.blob);
          await actions.write(recipePhotosPath(selection.recipeId), "POST", {
            imageId: uploaded.id,
          });
        } catch {
          photoFailed = true;
        }
      }
      actions.close();
      if (photoFailed)
        notify("下厨记录已保存，照片上传失败。可在菜谱详情重试。", "error");
      else notify("这顿饭已记下，库存已更新", "success");
    });
  }
  const matched =
    plan?.items.filter((item) => item.inventoryId && !item.skipDeduction) || [];
  const { missing, pantry } = cookStockNotices(plan?.items ?? []);
  const unresolved = matched.filter(
    (item) =>
      drafts[item.inventoryId!]?.action === "deduct" &&
      !drafts[item.inventoryId!]?.remaining.trim(),
  ).length;
  const title =
    selection.kind === "menu"
      ? `全部做完（${ids.length || data.todayMenu.length} 道菜）`
      : data.recipes.find((recipe) => recipe.id === selection.recipeId)?.name ||
        "做菜确认";
  return (
    <Modal
      title={title}
      onClose={() => {
        if (!busy) actions.close();
      }}
      className="cook-overlay"
      contentClassName="cook-dialog"
      footer={
        <>
          <span
            className={`cook-feedback${unresolved ? " needs-review" : ""}`}
            role="status"
          >
            {!plan ? (
              <DelayedFallback>正在核对库存…</DelayedFallback>
            ) : unresolved ? (
              `还有 ${unresolved} 项需要确认`
            ) : (
              "余量已确认，准备记下这顿饭"
            )}
          </span>
          <div className="inline-actions">
            <button className="btn" disabled={busy} onClick={actions.close}>
              再看看
            </button>
            <button
              className="btn btn-primary"
              disabled={
                busy ||
                !plan ||
                needsPreview ||
                !!unresolved ||
                state.scopeInvalid
              }
              onClick={() => void submit()}
            >
              {busy
                ? "处理中…"
                : selection.kind === "menu"
                  ? "确认全部做完"
                  : "记下这次下厨"}
            </button>
          </div>
        </>
      }
    >
      <div className="cook-intro-row">
        <p className="cook-intro">
          本次制作：
          {ids
            .map((id) => data.recipes.find((recipe) => recipe.id === id)?.name)
            .join("、")}
          （相同食材已自动合并用量）。
          <br />
          核对一下用完后的余量，没问题就可以记下这顿饭。
        </p>
        {plan && !error && !state.error && !needsPreview ? (
          <button
            className="btn btn-sm"
            disabled={busy || state.scopeInvalid}
            onClick={() => void recalculate()}
          >
            重新计算
          </button>
        ) : null}
      </div>
      {missing.length ? (
        <p className="done-conversion-note done-conversion-note--warn">
          库存里没记这些食材：{missing.join("、")}（仅记录做菜，不扣库存）。
        </p>
      ) : null}
      {pantry.length ? (
        <p className="done-conversion-note done-conversion-note--ok">
          常备调料（{pantry.join("、")}）默认不扣库存。
        </p>
      ) : null}
      {plan ? (
        <fieldset className="form-fields cook-fields" disabled={busy}>
          <div className="done-list">
            {matched.map((item) => (
              <CookRow
                key={`${item.inventoryId}:${plan.snapshot}`}
                item={item}
                draft={drafts[item.inventoryId!]!}
                onChange={(draft) =>
                  setDrafts((previous) => ({
                    ...previous,
                    [item.inventoryId!]: draft,
                  }))
                }
                canSaveConversion={!needsPreview && !state.scopeInvalid}
                saveConversion={(factor) => saveConversion(item, factor)}
              />
            ))}
            {!matched.length ? (
              <p className="cook-empty-deductions">
                这次没有需要扣减的库存，直接确认记下这顿饭就行。
              </p>
            ) : null}
          </div>
          <div className="cook-extras">
            <details className="cook-notes">
              <summary className="cook-extra-row">
                <CookExtraLabel icon="edit">下厨心得</CookExtraLabel>
                <span className="btn btn-sm cook-notes-toggle">
                  <span>填写</span>
                  <span>收起</span>
                </span>
              </summary>
              <label className="done-cook-notes">
                <span className="sr-only">这次做菜的备注</span>
                <textarea
                  rows={3}
                  maxLength={1000}
                  placeholder="比如：盐放少了一点、下次多炖五分钟…"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                />
              </label>
            </details>
            {selection.kind === "single" ? (
              <div className="cook-photo-entry">
                <div className="cook-extra-row">
                  <CookExtraLabel icon="camera">成品照片</CookExtraLabel>
                  <RecipePhotoPicker
                    id="cook-photo-file"
                    label={
                      compressingPhoto
                        ? "压缩中…"
                        : photo
                          ? "更换照片"
                          : "选择照片"
                    }
                    disabled={busy}
                    onPick={preparePhoto}
                  />
                </div>
                {photoError ? (
                  <p className="cook-photo-error" role="alert">
                    {photoError}
                  </p>
                ) : null}
                {photo ? (
                  <div className="recipe-image-controls">
                    <img
                      className="recipe-image-thumb"
                      src={photo.preview}
                      alt="待上传的成品照"
                    />
                    <span className="recipe-image-status">
                      已压缩至 {Math.ceil(photo.blob.size / 1024)} KB
                    </span>
                    <button
                      className="btn btn-sm"
                      type="button"
                      onClick={() => {
                        setPhoto(undefined);
                        setPhotoError("");
                      }}
                    >
                      移除照片
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </fieldset>
      ) : !error ? (
        <DelayedFallback>
          <div className="loading-state" role="status">
            正在计算合计用量…
          </div>
        </DelayedFallback>
      ) : null}
      {error && state.error ? <ErrorNotice message={error} /> : null}
      {error || state.error || needsPreview ? (
        <ErrorNotice
          message={
            (state.error && refreshErrorMessage(state.error)) ||
            error ||
            "换算已保存。请重新计算后再确认库存扣减。"
          }
        >
          <button
            className="btn"
            disabled={busy || state.scopeInvalid}
            onClick={() => void recalculate()}
          >
            重新计算
          </button>
        </ErrorNotice>
      ) : null}
    </Modal>
  );
}
function CookExtraLabel({
  icon,
  children,
}: {
  icon: "edit" | "camera";
  children: string;
}) {
  return (
    <span className="cook-extra-label">
      <Icon name={icon} />
      <span>{children}</span>
      <small>可选</small>
    </span>
  );
}

function CookRow({
  item,
  draft,
  onChange,
  canSaveConversion,
  saveConversion,
}: {
  item: CookItem;
  draft: CookDraft;
  onChange: (draft: CookDraft) => void;
  canSaveConversion: boolean;
  saveConversion: (factor: number) => Promise<void>;
}) {
  const selectId = useId();
  const [factor, setFactor] = useState("");
  const [open, setOpen] = useState(
    item.status !== "ready" ||
      !!item.insufficient ||
      draft.edited ||
      draft.needsReview,
  );
  function change(value: Partial<CookDraft>) {
    const next = { ...draft, ...value, edited: true };
    if (next.action !== "deduct" || next.remaining.trim())
      next.needsReview = false;
    onChange(next);
  }
  const remaining =
    draft.action === "skip"
      ? "不扣减"
      : draft.action === "remove"
        ? "已用完"
        : draft.remaining
          ? `${draft.remaining} ${draft.unit}`
          : "待确认";
  return (
    <details
      className="done-item"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="cook-line">
        <strong>{item.name}</strong>
        <span className="cook-balance">
          <span>
            {item.inventoryAmount} {item.inventoryUnit}
          </span>
          <span aria-hidden="true">→</span>
          <strong>{remaining}</strong>
        </span>
        <span className="cook-edit-caption" />
      </summary>
      <div className="cook-adjust-body">
        <p className="cook-recipe-amount">菜谱合计需要 {item.recipeAmount}</p>
        {item.status !== "ready" ? (
          <p className="done-conversion-note done-conversion-note--warn">
            {item.status === "needs-conversion"
              ? `「${item.neededUnit || "无单位"}」和「${item.inventoryUnit || "无单位"}」单位不同，没法直接换算`
              : "菜谱用量或库存没法直接换算"}
            ，请填一下用完还剩多少，或选这次不扣。
          </p>
        ) : item.conversionSource === "custom" ||
          item.conversionSource === "universal" ? (
          <p className="done-conversion-note done-conversion-note--ok">
            已按换算扣减 {item.convertedNeeded} {item.inventoryUnit}
          </p>
        ) : null}
        {draft.needsReview ? (
          <p className="done-conversion-note done-conversion-note--warn">
            库存、合计用量或换算已变化，请重新确认余量。
            {item.status === "ready" && item.remaining !== undefined ? (
              <button
                type="button"
                className="btn btn-xs"
                onClick={() =>
                  change({
                    remaining: item.remaining,
                    unit: item.inventoryUnit || "",
                  })
                }
              >
                使用计算结果 {item.remaining} {item.inventoryUnit}
              </button>
            ) : null}
          </p>
        ) : null}
        {item.insufficient ? (
          <p className="done-conversion-note done-conversion-note--warn">
            按菜谱算用量比库存多，已先按用完（0）估算，请按实际情况微调。
          </p>
        ) : null}
        {item.conversionPrompt?.fromUnit && item.conversionPrompt.toUnit ? (
          <div className="done-conversion-setup">
            <label>
              记住换算：1 {item.conversionPrompt.fromUnit} ={" "}
              <input
                className="done-conversion-factor"
                aria-label={`${item.name}的换算值`}
                type="number"
                min="0"
                step="any"
                value={factor}
                disabled={draft.action !== "deduct"}
                onChange={(event) => setFactor(event.target.value)}
              />
            </label>
            <span>{item.conversionPrompt.toUnit}</span>
            <button
              className="btn btn-xs"
              type="button"
              disabled={
                !canSaveConversion ||
                draft.action !== "deduct" ||
                !Number.isFinite(Number(factor)) ||
                Number(factor) <= 0
              }
              onClick={() => void saveConversion(Number(factor))}
            >
              保存并计算
            </button>
          </div>
        ) : null}
        <div className="done-item-edit">
          <div className="done-field">
            <span>当前库存</span>
            <span>
              {item.inventoryAmount} {item.inventoryUnit}
            </span>
          </div>
          <div className="done-field">
            <span>用完剩余</span>
            <span className="inv-row">
              <input
                type="text"
                className="done-remaining"
                aria-label={`${item.name}的剩余量`}
                inputMode="decimal"
                value={draft.remaining}
                disabled={draft.action !== "deduct"}
                onChange={(event) => change({ remaining: event.target.value })}
              />
              <input
                type="text"
                className="done-unit"
                aria-label={`${item.name}的剩余单位`}
                value={draft.unit}
                disabled={draft.action !== "deduct"}
                onChange={(event) => change({ unit: event.target.value })}
              />
            </span>
          </div>
          <div className="done-field cook-action-field">
            <label htmlFor={selectId}>本次怎么处理</label>
            <Select
              id={selectId}
              label={`${item.name}的处理方式`}
              value={draft.action}
              options={[
                { value: "deduct", label: "按填写的余量更新库存" },
                { value: "skip", label: "这次不扣减库存" },
                { value: "remove", label: "全用完了，移出库存" },
              ]}
              onChange={(action) => change({ action })}
            />
          </div>
        </div>
      </div>
    </details>
  );
}
