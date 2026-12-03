import { preloadInventoryDialog, preloadRecipeDialog } from "../dialog-loaders";
import { memo, useEffect, useMemo, useState } from "react";
import { useData, useKitchen, useKitchenActions } from "../state/data";
import { useFeedback, errorMessage } from "../state/feedback";
import type { CookPlan, Recipe, Tab } from "../types";
import { relativeDate } from "../lib/utils";
import {
  shoppingItems,
  shoppingText,
  summarizeAmounts,
  groupShoppingItems,
  type ShoppingItem,
} from "../lib/shopping";
import { copyText } from "../lib/download";
import { Icon } from "../components/Icon";
import { BrandMark } from "../components/BrandMark";
import { RecipeArt } from "../components/RecipeArt";
import { AsyncButton, EmptyState, ErrorNotice } from "../components/Controls";
const greetings = [
  "今天想吃点什么？从喜欢的味道开始。",
  "一顿家常饭，也值得好好安排。",
  "看看家里有什么，再想想今天吃什么。",
  "先选几道喜欢的菜，剩下的慢慢来。",
  "把日常过好，从好好吃饭开始。",
  "下厨不用赶，做点自己喜欢的。",
  "给今天留一点认真吃饭的时间。",
  "熟悉的拿手菜，或是想尝试的新味道。",
  "照顾好胃口，也照顾好自己。",
  "今天的餐桌，想留给哪些味道？",
];
const mealDate = new Intl.DateTimeFormat("zh-CN", {
  month: "long",
  day: "numeric",
});
const mealWeekday = new Intl.DateTimeFormat("zh-CN", { weekday: "long" });

export default function Menu({ navigate }: { navigate: (tab: Tab) => void }) {
  const data = useData();
  const { state, actions } = useKitchen();
  const { confirm, notify } = useFeedback();
  const recipes = useMemo(() => {
    const byId = new Map(data.recipes.map((recipe) => [recipe.id, recipe]));
    return data.todayMenu
      .map((id) => byId.get(id))
      .filter((recipe) => recipe !== undefined);
  }, [data.recipes, data.todayMenu]);
  const [retry, setRetry] = useState(0);
  const previewInput = useMemo(
    () => ({ recipeIds: data.todayMenu }),
    [recipes, data.todayMenu, data.inventory, data.unitConversions, retry],
  );
  const [preview, setPreview] = useState<{
    input: typeof previewInput;
    plan: CookPlan | null;
    error: string;
  } | null>(null);
  const [greeting] = useState(
    () => greetings[Math.floor(Math.random() * greetings.length)],
  );
  useEffect(() => {
    if (!previewInput.recipeIds.length) return;
    const controller = new AbortController();
    actions
      .request<CookPlan>("/api/cook-batch/preview", {
        method: "POST",
        body: previewInput,
        signal: controller.signal,
      })
      .then((plan) => {
        if (!controller.signal.aborted)
          setPreview({ input: previewInput, plan, error: "" });
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setPreview({
            input: previewInput,
            plan: null,
            error: errorMessage(error),
          });
      });
    return () => controller.abort();
  }, [previewInput, actions.request]);
  const current = preview?.input === previewInput ? preview : null;
  const items = useMemo(
    () => shoppingItems(recipes, current?.plan || null, !!current?.error),
    [recipes, current],
  );
  const {
    main: mainIngredients,
    seasonings,
    prepared,
  } = useMemo(() => groupShoppingItems(items), [items]);
  const needsPurchase = (item: ShoppingItem) =>
    ["missing", "short"].includes(item.readiness.status);
  const seasoningPurchase = seasonings.filter(needsPurchase).length;
  const purchase =
    mainIngredients.filter(needsPurchase).length + seasoningPurchase;
  const review = mainIngredients.length + seasonings.length - purchase;
  const prepSummary = [
    purchase
      ? `${purchase} 项待采购${seasoningPurchase ? `（含 ${seasoningPurchase} 项调料）` : ""}`
      : "",
    review ? `${review} 项待确认` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const today = new Date();
  return (
    <section id="panel-menu">
      <div className="page-header meal-page-header">
        <div className="page-heading">
          <div className="meal-title-row">
            <h2>今日菜单</h2>
            <p className="meal-date">
              {mealDate.format(today)} · {mealWeekday.format(today)}
            </p>
          </div>
          <p className="meal-greeting">{greeting}</p>
        </div>
        <div className="page-actions">
          {recipes.length ? (
            <>
              <AsyncButton
                className="btn meal-clear"
                onClick={async () => {
                  if (
                    await confirm({
                      title: "清空今天的菜单？",
                      message:
                        "只会把菜品移出今日菜单，菜谱和库存都会原样保留。",
                      confirmText: "清空",
                    })
                  )
                    await actions.write("/api/menu", "DELETE");
                }}
              >
                清空菜单
              </AsyncButton>
              <button
                className="btn btn-primary"
                onClick={() =>
                  actions.open({
                    kind: "cook",
                    selection: {
                      kind: "menu",
                      initialPlan:
                        !state.loading && !state.error && !state.scopeInvalid
                          ? (current?.plan ?? undefined)
                          : undefined,
                    },
                  })
                }
              >
                <Icon name="check" />
                全部做完
              </button>
            </>
          ) : null}
        </div>
      </div>
      <div className="meal-layout">
        <div className="meal-table">
          {!recipes.length ? (
            <div className="meal-empty">
              <EmptyState
                illustration={<BrandMark />}
                title={
                  data.recipes.length
                    ? "从一道喜欢的菜开始"
                    : "先记下一道拿手菜"
                }
                description={
                  data.recipes.length
                    ? "选好想做的菜，缺什么料、该买多少会自动帮你理出来。"
                    : "手写一份，或让 AI 帮忙起草，慢慢攒出自己的私房菜谱。"
                }
              >
                <div className="meal-empty-actions">
                  <button
                    className="btn btn-primary"
                    onPointerEnter={
                      data.recipes.length ? undefined : preloadRecipeDialog
                    }
                    onFocus={
                      data.recipes.length ? undefined : preloadRecipeDialog
                    }
                    onClick={() =>
                      data.recipes.length
                        ? navigate("recipes")
                        : actions.open({ kind: "recipe" })
                    }
                  >
                    {data.recipes.length ? "挑选菜谱" : "新建第一份菜谱"}
                  </button>
                  <button className="btn" onClick={() => navigate("inventory")}>
                    看看冰箱里有什么
                  </button>
                </div>
              </EmptyState>
            </div>
          ) : (
            <div className="meal-plates">
              {recipes.map((recipe) => (
                <MealPlate key={recipe.id} recipe={recipe} />
              ))}
              <button
                type="button"
                className="meal-plate-add"
                onClick={() => navigate("recipes")}
              >
                <Icon name="plus" />
                添一道菜
              </button>
            </div>
          )}
        </div>
        <aside id="menuShoppingList" aria-label="备料清单">
          {!recipes.length ? (
            <div className="prep-note prep-note--empty">
              <h3>选好菜，备料就有数</h3>
              <p>把菜加入菜单，这里会自动合并用量、对照库存，列出该补的料。</p>
            </div>
          ) : (
            <div className="prep-note">
              <div className="prep-heading">
                <h3>备料清单</h3>
                <span className="prep-total">{items.length} 项食材</span>
              </div>
              <p className="prep-summary" role="status">
                {!current
                  ? "正在对照库存算用量…"
                  : current.error
                    ? "库存暂时没对上，点下面重新算一下。"
                    : prepSummary || "食材已备齐，准备开火吧。"}
              </p>
              <div
                className="prep-scroll"
                role="region"
                aria-label="备料条目"
                tabIndex={0}
              >
                {current?.error ? (
                  <ErrorNotice message={current.error}>
                    <AsyncButton
                      onClick={async () => {
                        await actions.reload();
                        setRetry((value) => value + 1);
                      }}
                    >
                      重新核对
                    </AsyncButton>
                  </ErrorNotice>
                ) : null}
                {mainIngredients.length && seasonings.length ? (
                  <h4 className="prep-group-heading">待备主材</h4>
                ) : null}
                {mainIngredients.map((item) => (
                  <PrepItem key={item.name} item={item} />
                ))}
                {seasonings.length ? (
                  <PrepGroup
                    label={`葱姜蒜与调料（${seasonings.length} 项）`}
                    items={seasonings}
                    initiallyOpen={!mainIngredients.length}
                  />
                ) : null}
                {prepared.length ? (
                  <PrepGroup
                    label={`已备齐 ${prepared.length} 项`}
                    items={prepared}
                  />
                ) : null}
              </div>
              <footer className="prep-footer">
                <span>带去买菜或备料</span>
                <div>
                  <AsyncButton
                    className="btn btn-sm"
                    onClick={async () => {
                      await copyText(shoppingText(items, recipes));
                      notify("备料清单已复制", "success");
                    }}
                  >
                    复制清单
                  </AsyncButton>
                  <AsyncButton
                    className="btn btn-sm"
                    onClick={async () => {
                      const { shoppingImage } =
                        await import("../lib/shopping-image");
                      await shoppingImage(items, recipes);
                    }}
                  >
                    存为图片
                  </AsyncButton>
                </div>
              </footer>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}

const MealPlate = memo(function MealPlate({ recipe }: { recipe: Recipe }) {
  const actions = useKitchenActions();
  const tags = [...new Set(recipe.tags)].slice(0, 2);
  return (
    <article className="meal-plate">
      <RecipeArt recipe={recipe} />
      <div className="dish-copy">
        <h3>
          <button
            type="button"
            className="dish-title"
            onPointerEnter={preloadRecipeDialog}
            onFocus={preloadRecipeDialog}
            onClick={() => actions.open({ kind: "recipe", id: recipe.id })}
          >
            {recipe.name}
          </button>
        </h3>
        {tags.length ? (
          <div className="dish-tags">
            {tags.map((tag) => (
              <span key={tag}>{tag}</span>
            ))}
          </div>
        ) : null}
        <p className="dish-meta">
          {recipe.ingredients.length} 种食材 · {recipe.steps.length} 步 ·{" "}
          {relativeDate(recipe.cookedDates.at(-1))}
        </p>
      </div>
      <div className="dish-footer">
        <button
          type="button"
          className="btn btn-sm dish-cook"
          aria-label={`做完了：${recipe.name}`}
          onClick={() =>
            actions.open({
              kind: "cook",
              selection: { kind: "single", recipeId: recipe.id },
            })
          }
        >
          <Icon name="cook" />
          做完了
        </button>
        <AsyncButton
          className="btn btn-sm dish-remove"
          aria-label={`将${recipe.name}移出菜单`}
          onClick={() => actions.write(`/api/menu/${recipe.id}`, "DELETE")}
        >
          <Icon name="xmark" />
          移出
        </AsyncButton>
      </div>
    </article>
  );
});

function PrepGroup({
  label,
  items,
  initiallyOpen = false,
}: {
  label: string;
  items: ShoppingItem[];
  initiallyOpen?: boolean;
}) {
  return (
    <details className="prep-group" open={initiallyOpen}>
      <summary>
        <span>{label}</span>
        <span className="prep-disclosure" aria-hidden="true" />
      </summary>
      <div className="prep-group-body">
        {items.map((item) => (
          <PrepItem key={item.name} item={item} />
        ))}
      </div>
    </details>
  );
}

function PrepItem({ item }: { item: ShoppingItem }) {
  const { actions } = useKitchen();
  const { readiness } = item;
  const { status } = readiness;
  const sources = new Map<string, string[]>();
  item.recipes.forEach((name, index) => {
    const amounts = sources.get(name) ?? [];
    amounts.push(item.amounts[index]);
    sources.set(name, amounts);
  });
  const shortage = status === "short" ? readiness.shortage : undefined;
  const unit = shortage?.unit ? ` ${shortage.unit}` : "";
  const showDetail = status === "review" || status === "checking";
  const amount = summarizeAmounts(item.amounts);
  return (
    <div className={`prep-item prep-item--${status}`}>
      <div className="prep-item-heading">
        <div className="prep-item-name">
          <strong>{item.name}</strong>{" "}
          {shortage ? (
            <span
              className="prep-item-amount prep-item-amount--short"
              title={`库存 ${shortage.stock}${unit}，共需 ${shortage.needed}${unit}，还差 ${shortage.missing}${unit}`}
            >
              缺 {shortage.missing}/{shortage.needed}
              {unit}
            </span>
          ) : (
            <span className="prep-item-amount" title={amount}>
              {amount}
            </span>
          )}
        </div>
        <div className="prep-item-actions">
          <span className={`prep-status prep-status--${status}`}>
            {readiness.label}
          </span>
          {status === "missing" ? (
            <button
              className="prep-inline-action"
              aria-label={`+ 入库：${item.name}`}
              onPointerEnter={preloadInventoryDialog}
              onFocus={preloadInventoryDialog}
              onClick={() =>
                actions.open({ kind: "inventory", name: item.name })
              }
            >
              <Icon name="plus" />
              <span>入库</span>
            </button>
          ) : readiness.inventoryId && ["short", "review"].includes(status) ? (
            <button
              className="prep-inline-action"
              aria-label={`更新库存：${item.name}`}
              onPointerEnter={preloadInventoryDialog}
              onFocus={preloadInventoryDialog}
              onClick={() =>
                actions.open({ kind: "inventory", id: readiness.inventoryId })
              }
            >
              <Icon name="sync" />
              <span>更新</span>
            </button>
          ) : null}
        </div>
      </div>
      <div className="prep-item-meta">
        {sources.size > 1 ? (
          <details className="prep-sources">
            <summary>用于 {sources.size} 道菜</summary>
            <div className="prep-source-lines">
              {Array.from(sources, ([name, amounts]) => (
                <p key={name}>
                  {name}：{amounts.join(" + ")}
                </p>
              ))}
            </div>
          </details>
        ) : (
          <p className="prep-source-name">用于 {item.recipes[0]}</p>
        )}
        {showDetail ? (
          <p className="prep-item-detail">{readiness.detail}</p>
        ) : null}
      </div>
    </div>
  );
}
