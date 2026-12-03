import { useEffect, useRef, useState } from "react";
import { safeParseJSON, validateAiRecipe } from "../lib/ai-recipe.js";
import { useData, useKitchen } from "../state/data";
import { errorMessage, useFeedback } from "../state/feedback";
import type { RecipeDraft, RecipePhoto } from "../types";
import { presetTags, relativeDate } from "../lib/utils";
import { Modal } from "../components/Modal";
import { Icon } from "../components/Icon";
import { RecipePhotoFrame } from "../components/RecipePhotos";
import {
  RecipeAttribution,
  visibleRecipeContributors,
} from "../components/RecipeAttribution";
import { recipeRatingPath, StarRating } from "../components/StarRating";
import {
  recipePhotoLimit,
  recipePhotos,
  recipePhotosPath,
  uploadRecipePhoto,
} from "../lib/recipe-photos";
import { compressRecipeImage } from "../lib/image-compress";
import { ErrorNotice } from "../components/Controls";
export default function RecipeDialog({
  id,
  username,
}: {
  id?: string;
  username: string;
}) {
  const data = useData();
  const { actions, state } = useKitchen();
  const { confirm, notify } = useFeedback();
  const recipe = data.recipes.find((recipe) => recipe.id === id);
  const { creator, editor } = visibleRecipeContributors(
    recipe,
    state.scope,
    username,
  );
  const [mode, setMode] = useState<"view" | "edit">(id ? "view" : "edit");
  const [draft, setDraft] = useState<RecipeDraft>(() =>
    recipe
      ? {
          name: recipe.name,
          tags: recipe.tags,
          ingredients: recipe.ingredients.map((item) => ({
            name: item.name,
            amount: item.amount,
            optional: item.optional,
          })),
          steps: [...recipe.steps],
          notes: recipe.notes,
          source: recipe.source,
          rating: recipe.rating,
          images: recipePhotos(recipe),
        }
      : {
          name: "",
          tags: [],
          ingredients: [{ name: "", amount: "", optional: false }],
          steps: [""],
          notes: "",
          source: "manual",
          rating: 0,
          images: [],
        },
  );
  const [tagText, setTagText] = useState(() => draft.tags.join(", "));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [instruction, setInstruction] = useState("");
  const [progress, setProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [publishedRating, setPublishedRating] = useState<number>();
  const [publishedPhotos, setPublishedPhotos] = useState<RecipePhoto[]>();
  const [activePhoto, setActivePhoto] = useState<string>();
  const photos = publishedPhotos ?? recipePhotos(recipe);
  const aiAbort = useRef<AbortController | null>(null);
  const lock = useRef(false);
  useEffect(() => () => aiAbort.current?.abort(), []);
  useEffect(() => {
    function warn(event: BeforeUnloadEvent) {
      if (dirty) {
        event.preventDefault();
        event.returnValue = "";
      }
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  function update(value: Partial<RecipeDraft>) {
    setDraft((previous) => ({ ...previous, ...value }));
    setDirty(true);
  }
  async function close() {
    if (busy) return;
    if (
      !dirty ||
      (await confirm({
        title: "放弃修改",
        message: "菜谱还没保存，现在关闭会丢掉刚才改的内容，确定放弃吗？",
        confirmText: "放弃",
      }))
    )
      actions.close();
  }
  async function run(task: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function uploadImage(file: File) {
    void run(async () => {
      setUploading(true);
      try {
        const compressed = await compressRecipeImage(file);
        const uploaded = await uploadRecipePhoto(compressed);
        if (mode === "view" && id) {
          const result = await actions.write<{ images: RecipePhoto[] }>(
            recipePhotosPath(id),
            "POST",
            { imageId: uploaded.id },
          );
          setPublishedPhotos(result.images);
        } else {
          update({
            images: [
              {
                id: uploaded.id,
                url: uploaded.url,
                uploadedAt: uploaded.uploadedAt,
              },
              ...recipePhotos(draft),
            ].slice(0, recipePhotoLimit),
          });
        }
        setActivePhoto(uploaded.id);
        notify(
          `照片已上传，已压缩至 ${Math.ceil(uploaded.size / 1024)} KB`,
          "success",
        );
      } finally {
        setUploading(false);
      }
    });
  }
  function removePhoto(photoId: string) {
    if (mode === "edit") {
      update({
        images: recipePhotos(draft).filter(({ id }) => id !== photoId),
      });
      return;
    }
    if (!id) return;
    void run(async () => {
      const result = await actions.write<{ images: RecipePhoto[] }>(
        `${recipePhotosPath(id)}/${encodeURIComponent(photoId)}`,
        "DELETE",
      );
      setPublishedPhotos(result.images);
    });
  }
  async function save() {
    await run(async () => {
      const ingredients = draft.ingredients
        .filter((item) => item.name.trim())
        .map((item) => ({
          ...item,
          name: item.name.trim(),
          amount: item.amount.trim(),
        }));
      if (!ingredients.length) throw new Error("请至少添加一种食材");
      await actions.write(
        id ? `/api/recipes/${id}` : "/api/recipes",
        id ? "PUT" : "POST",
        {
          ...draft,
          imageIds: recipePhotos(draft).map(({ id }) => id),
          name: draft.name.trim(),
          tags: [
            ...new Set(
              tagText
                .split(/[,，]/)
                .map((tag) => tag.trim())
                .filter(Boolean),
            ),
          ],
          ingredients,
          steps: draft.steps.map((step) => step.trim()).filter(Boolean),
        },
      );
      setDirty(false);
      actions.close();
      notify("菜谱已保存", "success");
    });
  }
  async function removeRecipe() {
    if (!id) return;
    await run(async () => {
      if (
        !(await confirm({
          title: "删除这份菜谱？",
          message: <strong>「{recipe?.name || draft.name}」</strong>,
          description:
            "删除后将从菜谱库和今日菜单移除，以往的做菜记录仍会保留；删除后无法恢复。",
          confirmText: "删除菜谱",
          intent: "danger",
        }))
      )
        return;
      await actions.write(`/api/recipes/${id}`, "DELETE");
      setDirty(false);
      actions.close();
      notify("菜谱已删除", "success");
    });
  }
  async function generate(kind: "generate" | "modify") {
    await run(async () => {
      if (kind === "generate" && !draft.name.trim())
        throw new Error("请输入想做的菜名");
      if (kind === "modify" && !instruction.trim())
        throw new Error("请输入修改要求");
      const hasRecipeContent =
        tagText.trim() ||
        draft.notes.trim() ||
        draft.rating ||
        draft.ingredients.some(
          (item) => item.name.trim() || item.amount.trim(),
        ) ||
        draft.steps.some((step) => step.trim());
      if (
        dirty &&
        (kind === "modify" || hasRecipeContent) &&
        !(await confirm({
          title: "让 AI 帮改这份菜谱？",
          message: "生成后会覆盖表单里的当前内容，保存前你还可以逐项微调。",
          confirmText: "继续",
        }))
      )
        return;
      aiAbort.current = new AbortController();
      setProgress(0);
      const { imageId, imageUrl, images, ...recipeContent } = draft;
      let references: string[] = [];
      const content = await actions.stream(
        `/api/ai/${kind === "generate" ? "generate-recipe" : "modify-recipe"}`,
        kind === "generate"
          ? { dishName: draft.name.trim() }
          : {
              recipe: {
                ...recipeContent,
                tags: [
                  ...new Set(
                    tagText
                      .split(/[,，]/)
                      .map((tag) => tag.trim())
                      .filter(Boolean),
                  ),
                ],
              },
              instruction: instruction.trim(),
            },
        aiAbort.current.signal,
        (partial) => setProgress(partial.length),
        (names) => {
          references = names;
        },
      );
      const result = validateAiRecipe(safeParseJSON(content));
      update({
        ...result,
        images,
        source: kind === "generate" ? "ai" : draft.source,
      });
      setTagText(result.tags.join(", "));
      notify(
        kind === "generate" && references.length
          ? `已参考${references.map((name) => `《${name}》`).join("、")}起草完成，看看合不合口味再保存`
          : "AI 已帮你填好，看看合不合口味再保存",
        "success",
      );
    });
  }
  const deleteButton = id ? (
    <button
      type="button"
      className="btn btn-danger recipe-delete"
      disabled={busy}
      onClick={() => void removeRecipe()}
    >
      <Icon name="trash" />
      删除菜谱
    </button>
  ) : null;
  return (
    <Modal
      title={mode === "view" ? "菜谱详情" : id ? "编辑菜谱" : "新建菜谱"}
      onClose={() => void close()}
      contentClassName="recipe-modal"
      footer={
        mode === "view" ? (
          <>
            {deleteButton}
            <button
              className="btn btn-primary"
              disabled={busy}
              onClick={() => {
                setDraft((previous) => ({
                  ...previous,
                  images: photos,
                  rating: publishedRating ?? recipe?.rating ?? previous.rating,
                }));
                setMode("edit");
              }}
            >
              <Icon name="edit" />
              编辑菜谱
            </button>
          </>
        ) : (
          <>
            {deleteButton}
            <button
              className="btn"
              disabled={busy}
              onClick={() => void close()}
            >
              取消
            </button>
            <button
              className="btn btn-primary"
              form="recipe-form"
              type="submit"
              disabled={busy}
            >
              {busy ? "处理中…" : "保存菜谱"}
            </button>
          </>
        )
      }
    >
      {mode === "view" && recipe ? (
        <div className="recipe-viewer">
          <RecipePhotoFrame
            photos={photos}
            activeId={activePhoto}
            name={recipe.name}
            inputId="recipe-view-photo-file"
            uploading={uploading}
            disabled={busy}
            onPick={uploadImage}
            onSelect={setActivePhoto}
            onRemove={removePhoto}
          />
          <div className="viewer-head">
            <h3 className="viewer-title">{recipe.name}</h3>
            <div className="viewer-tags">
              {recipe.tags.map((tag) => (
                <span key={tag} className="viewer-tag">
                  {tag}
                </span>
              ))}
            </div>
            <div className="viewer-meta">
              <StarRating
                value={publishedRating ?? recipe.rating}
                disabled={busy || state.scopeInvalid}
                onChange={(rating) =>
                  void run(async () => {
                    const saved = await actions.write<{ rating: number }>(
                      recipeRatingPath(recipe.id),
                      "PATCH",
                      { rating },
                    );
                    setPublishedRating(saved.rating);
                  })
                }
              />
              <span className="viewer-stat">
                <Icon name="cook" />
                已做 {recipe.cookedDates.length} 次
              </span>
              <span className="viewer-stat">
                <Icon name="clock" />
                {relativeDate(recipe.cookedDates.at(-1))}
              </span>
              {creator ? <RecipeAttribution name={creator} /> : null}
              {editor ? (
                <RecipeAttribution name={editor} kind="last-edit" />
              ) : null}
              {recipe.source === "ai" ? (
                <span className="viewer-source">
                  <Icon name="sparkle" />
                  AI 起草
                </span>
              ) : null}
            </div>
          </div>
          <section className="viewer-section">
            <h4 className="viewer-section__title">食材</h4>
            <ul className="viewer-ings">
              {recipe.ingredients.map((item, index) => (
                <li
                  className={`viewer-ing${item.optional ? " viewer-ing--opt" : ""}`}
                  key={index}
                >
                  <span className="viewer-ing__name">{item.name}</span>
                  <span className="viewer-ing__amt">{item.amount}</span>
                  {item.optional ? (
                    <span className="viewer-ing__opt">可选</span>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
          <section className="viewer-section">
            <h4 className="viewer-section__title">步骤</h4>
            <ol className="viewer-steps">
              {recipe.steps.map((step, index) => (
                <li className="viewer-step" key={index}>
                  {step}
                </li>
              ))}
            </ol>
          </section>
          {recipe.notes ? (
            <section className="viewer-section">
              <h4 className="viewer-section__title">菜谱备注</h4>
              <p className="viewer-notes">{recipe.notes}</p>
            </section>
          ) : null}
          {data.history.some((item) => item.recipeId === id && item.notes) ? (
            <section className="viewer-section">
              <h4 className="viewer-section__title">下厨心得</h4>
              {data.history
                .filter((item) => item.recipeId === id && item.notes)
                .map((item) => (
                  <article className="viewer-cooking-note" key={item.id}>
                    <div>
                      {new Date(item.cookedAt).toLocaleString("zh-CN")}
                      {item.username ? ` · ${item.username}` : ""}
                    </div>
                    <p>{item.notes}</p>
                  </article>
                ))}
            </section>
          ) : null}
        </div>
      ) : (
        <>
          <div className="ai-panel">
            <div className="ai-panel__copy">
              {id ? (
                <label htmlFor="recipe-ai-input" className="ai-panel__label">
                  <Icon name="sparkle" /> AI 微调
                </label>
              ) : (
                <span className="ai-panel__label">
                  <Icon name="sparkle" /> AI 帮起草
                </span>
              )}
              {!id ? <p>根据下方菜名，先写一份食材和步骤。</p> : null}
            </div>
            {id ? (
              <input
                id="recipe-ai-input"
                className="search-input ai-panel__input"
                disabled={busy}
                value={instruction}
                placeholder="例如：换成牛肉、少油微辣"
                maxLength={1000}
                onChange={(event) => setInstruction(event.target.value)}
              />
            ) : null}
            <button
              className="btn ai-panel__action"
              type="button"
              disabled={busy || !(id ? instruction.trim() : draft.name.trim())}
              onClick={() => void generate(id ? "modify" : "generate")}
            >
              {busy && progress
                ? `已接收 ${progress} 字`
                : id
                  ? "应用修改"
                  : "起草菜谱"}
            </button>
          </div>
          <form
            id="recipe-form"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <fieldset disabled={busy} className="form-fields">
              <div className="form-group">
                <label htmlFor="recipe-image-file">菜品图片</label>
                <RecipePhotoFrame
                  photos={recipePhotos(draft)}
                  activeId={activePhoto}
                  name={draft.name}
                  inputId="recipe-image-file"
                  uploading={uploading}
                  disabled={busy}
                  onPick={uploadImage}
                  onSelect={setActivePhoto}
                  onRemove={removePhoto}
                />
              </div>
              <div className="form-group">
                <label htmlFor="recipe-name">菜名</label>
                <input
                  id="recipe-name"
                  required
                  maxLength={100}
                  value={draft.name}
                  onChange={(event) => update({ name: event.target.value })}
                />
              </div>
              <div className="form-group">
                <label htmlFor="recipe-tags">标签（逗号分隔）</label>
                <input
                  id="recipe-tags"
                  value={tagText}
                  onChange={(event) => {
                    setTagText(event.target.value);
                    setDirty(true);
                  }}
                />
                <div className="tag-suggestions">
                  {presetTags.map((tag) => (
                    <button
                      type="button"
                      className="tag-chip"
                      key={tag}
                      onClick={() => {
                        setTagText((previous) =>
                          [
                            ...new Set([
                              ...previous
                                .split(/[,，]/)
                                .map((tag) => tag.trim())
                                .filter(Boolean),
                              tag,
                            ]),
                          ].join(", "),
                        );
                        setDirty(true);
                      }}
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              </div>
              <div className="form-group">
                <label>评分</label>
                <StarRating
                  value={draft.rating}
                  disabled={busy}
                  onChange={(rating) => update({ rating })}
                />
              </div>
              <div className="form-group">
                <label>食材</label>
                {draft.ingredients.map((item, index) => (
                  <div className="ingredient-row" key={index}>
                    <input
                      className="ingredient-name"
                      aria-label={`食材 ${index + 1} 名称`}
                      placeholder="食材名称"
                      value={item.name}
                      maxLength={100}
                      onChange={(event) =>
                        update({
                          ingredients: draft.ingredients.map((row, i) =>
                            i === index
                              ? { ...row, name: event.target.value }
                              : row,
                          ),
                        })
                      }
                    />
                    <input
                      className="ingredient-amount"
                      aria-label={`食材 ${index + 1} 用量`}
                      placeholder="用量（如 200g、2个）"
                      value={item.amount}
                      maxLength={100}
                      onChange={(event) =>
                        update({
                          ingredients: draft.ingredients.map((row, i) =>
                            i === index
                              ? { ...row, amount: event.target.value }
                              : row,
                          ),
                        })
                      }
                    />
                    <label className="inline-checkbox">
                      <input
                        type="checkbox"
                        checked={!!item.optional}
                        onChange={(event) =>
                          update({
                            ingredients: draft.ingredients.map((row, i) =>
                              i === index
                                ? { ...row, optional: event.target.checked }
                                : row,
                            ),
                          })
                        }
                      />
                      可选
                    </label>
                    <button
                      type="button"
                      className="row-remove"
                      aria-label={`移除食材 ${index + 1}`}
                      onClick={() =>
                        update({
                          ingredients: draft.ingredients.filter(
                            (_, i) => i !== index,
                          ),
                        })
                      }
                    >
                      <Icon name="xmark" />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  className="btn btn-ghost btn-full"
                  onClick={() =>
                    update({
                      ingredients: [
                        ...draft.ingredients,
                        { name: "", amount: "", optional: false },
                      ],
                    })
                  }
                >
                  + 添加食材
                </button>
              </div>
              <div className="form-group">
                <label>步骤</label>
                {draft.steps.map((step, index) => (
                  <div className="step-row" key={index}>
                    <span className="step-num">{index + 1}</span>
                    <textarea
                      aria-label={`步骤 ${index + 1}`}
                      value={step}
                      rows={2}
                      maxLength={2000}
                      onChange={(event) =>
                        update({
                          steps: draft.steps.map((row, i) =>
                            i === index ? event.target.value : row,
                          ),
                        })
                      }
                    />
                    <button
                      type="button"
                      className="row-remove"
                      aria-label={`移除步骤 ${index + 1}`}
                      onClick={() =>
                        update({
                          steps: draft.steps.filter((_, i) => i !== index),
                        })
                      }
                    >
                      <Icon name="xmark" />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  className="btn btn-ghost btn-full"
                  onClick={() => update({ steps: [...draft.steps, ""] })}
                >
                  + 添加步骤
                </button>
              </div>
              <div className="form-group">
                <label htmlFor="recipe-notes">菜谱备注</label>
                <textarea
                  id="recipe-notes"
                  rows={3}
                  maxLength={5000}
                  placeholder="记点火候、口味偏好或小窍门…"
                  value={draft.notes}
                  onChange={(event) => update({ notes: event.target.value })}
                />
              </div>
            </fieldset>
          </form>
        </>
      )}
      {error ? <ErrorNotice message={error} /> : null}
    </Modal>
  );
}
