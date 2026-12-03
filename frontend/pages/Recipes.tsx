import { preloadRecipeDialog } from "../dialog-loaders";
import {
  memo,
  useDeferredValue,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { useData, useKitchen, useKitchenActions } from "../state/data";
import { useFeedback } from "../state/feedback";
import type { Recipe, Scope } from "../types";
import {
  inventoryNameIndex,
  missingIngredients,
  relativeDate,
} from "../lib/utils";
import { RecipeArt } from "../components/RecipeArt";
import {
  RecipeAttribution,
  visibleRecipeContributors,
} from "../components/RecipeAttribution";
import { SavedRecipeRating } from "../components/StarRating";
import { Icon } from "../components/Icon";
import { BrandMark } from "../components/BrandMark";
import { AsyncButton, EmptyState, PageHeader } from "../components/Controls";
const RecipeCard = memo(function RecipeCard({
  recipe,
  inMenu,
  missing,
  scope,
  username,
}: {
  recipe: Recipe;
  inMenu: boolean;
  missing: number;
  scope: Scope;
  username: string;
}) {
  const actions = useKitchenActions();
  const { notify } = useFeedback();
  const titleId = useId();
  const { creator, editor } = visibleRecipeContributors(
    recipe,
    scope,
    username,
  );
  const distinctEditor = editor !== creator ? editor : "";
  return (
    <article className={`recipe-card${inMenu ? " in-menu" : ""}`}>
      <RecipeArt recipe={recipe} />
      <button
        type="button"
        className="recipe-card-open"
        aria-labelledby={titleId}
        onPointerEnter={preloadRecipeDialog}
        onFocus={preloadRecipeDialog}
        onClick={() => actions.open({ kind: "recipe", id: recipe.id })}
      />
      <h3 id={titleId} className="card-name">
        {recipe.name}
      </h3>
      <div className="card-tags">
        {recipe.tags.map((tag) => (
          <span className="tag" key={tag}>
            {tag}
          </span>
        ))}
      </div>
      <div className="card-meta">
        <span>
          <Icon name="leaf" />
          {recipe.ingredients.length} 种食材
        </span>
        <span>
          <Icon name="menu" />
          {recipe.steps.length} 步
        </span>
        <span
          className={missing ? "card-meta__missing" : "card-meta__ready"}
          title="家里有这类食材，具体够不够会在加入菜单和做菜时细算"
        >
          {missing ? `还差 ${missing} 样` : "食材都有"}
        </span>
      </div>
      <div className="card-meta card-rating-meta">
        <SavedRecipeRating recipeId={recipe.id} value={recipe.rating} />
        <span>
          {recipe.cookedDates.length
            ? `做过 ${recipe.cookedDates.length} 次 · ${relativeDate(recipe.cookedDates.at(-1))}`
            : "还没做过"}
        </span>
      </div>
      {creator || distinctEditor ? (
        <div className="card-meta card-attribution-meta">
          {creator ? <RecipeAttribution name={creator} /> : null}
          {distinctEditor ? (
            <RecipeAttribution name={distinctEditor} kind="edited" />
          ) : null}
        </div>
      ) : null}
      <div className="card-footer">
        <span className="card-hint">
          {inMenu ? (
            <>
              <Icon name="check" />
              已在菜单
            </>
          ) : (
            "留给下一餐"
          )}
        </span>
        <div className="inline-actions">
          <AsyncButton
            className="btn btn-xs recipe-sync"
            aria-label={`同步到${scope === "personal" ? "家庭" : "个人"}：${recipe.name}`}
            title="同步菜谱"
            onClick={async () => {
              const result = await actions.write<{ skipped: boolean }>(
                `/api/recipes/${recipe.id}/sync`,
                "POST",
                { to: scope === "personal" ? "family" : "personal" },
              );
              if (result.skipped) notify("内容已是最新，无需同步", "info");
              else notify("菜谱已同步", "success");
            }}
          >
            <Icon name="sync" />
          </AsyncButton>
          <AsyncButton
            className={`btn btn-xs${inMenu ? "" : " btn-primary"}`}
            aria-label={`${inMenu ? "移出" : "加入"}菜单：${recipe.name}`}
            onClick={() =>
              actions.write(
                `/api/menu/${recipe.id}`,
                inMenu ? "DELETE" : "POST",
              )
            }
          >
            <Icon name={inMenu ? "xmark" : "plus"} />
            {inMenu ? "移出菜单" : "加入菜单"}
          </AsyncButton>
        </div>
      </div>
    </article>
  );
});
export default function Recipes({ username }: { username: string }) {
  const data = useData();
  const { state, actions } = useKitchen();
  const { confirm, notify } = useFeedback();
  const inventory = useMemo(
    () => inventoryNameIndex(data.inventory),
    [data.inventory],
  );
  const missingById = useMemo(
    () =>
      new Map(
        data.recipes.map((recipe) => [
          recipe.id,
          missingIngredients(recipe, inventory).length,
        ]),
      ),
    [data.recipes, inventory],
  );
  const menuIds = useMemo(() => new Set(data.todayMenu), [data.todayMenu]);
  const [search, setSearch] = useState("");
  const [tag, setTag] = useState("");
  const [limit, setLimit] = useState(40);
  const sentinel = useRef<HTMLDivElement>(null);
  const query = useDeferredValue(search.trim().toLowerCase());
  const tags = [...new Set(data.recipes.flatMap((recipe) => recipe.tags))];
  const recipes = data.recipes.filter(
    (recipe) =>
      (!tag || recipe.tags.includes(tag)) &&
      (!query ||
        [
          recipe.name,
          ...recipe.tags,
          ...recipe.ingredients.map((item) => item.name),
        ].some((text) => text.toLowerCase().includes(query))),
  );
  const hasMore = recipes.length > limit;
  useEffect(() => {
    if (!hasMore || !sentinel.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting))
          setLimit((value) => value + 40);
      },
      { rootMargin: "400px" },
    );
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [hasMore, limit, query, tag]);
  function reset() {
    setSearch("");
    setTag("");
    setLimit(40);
  }
  return (
    <section id="panel-recipes">
      <PageHeader
        title="菜谱库"
        description="记下顺手的家常菜，也收好想试的新做法"
      >
        <AsyncButton
          className="btn recipe-sync"
          onClick={async () => {
            if (
              !(await confirm({
                title: "同步全部菜谱",
                message: `会把当前菜谱同步到${state.scope === "personal" ? "家庭" : "个人"}菜谱库；同名且内容不同的菜谱会按当前菜谱覆盖，做菜记录互不影响。`,
                confirmText: "同步",
              }))
            )
              return;
            const result = await actions.write<{
              synced: number;
              updated: number;
              skipped: number;
            }>("/api/sync-all", "POST", {
              from: state.scope,
              to: state.scope === "personal" ? "family" : "personal",
            });
            notify(
              `同步完成：新增 ${result.synced} 份，更新 ${result.updated} 份${result.skipped ? `，跳过 ${result.skipped} 份` : ""}`,
              "success",
            );
          }}
        >
          <Icon name="sync" />
          同步全部
        </AsyncButton>
        <button
          className="btn btn-primary"
          onPointerEnter={preloadRecipeDialog}
          onFocus={preloadRecipeDialog}
          onClick={() => actions.open({ kind: "recipe" })}
        >
          <Icon name="plus" />
          新建菜谱
        </button>
      </PageHeader>
      <div className="page-controls recipe-controls">
        <div className="search-wrapper">
          <Icon name="search" className="search-icon" />
          <input
            className="search-input"
            aria-label="搜索菜谱、标签或食材"
            placeholder="搜索菜名、标签或食材"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setLimit(40);
            }}
          />
        </div>
      </div>
      {tags.length ? (
        <div className="tag-filters" role="group" aria-label="按标签筛选菜谱">
          {["", ...tags].map((value) => (
            <button
              key={value}
              className={`tag-filter${tag === value ? " active" : ""}`}
              aria-pressed={tag === value}
              onClick={() => {
                setTag(value === tag ? "" : value);
                setLimit(40);
              }}
            >
              {value || "全部"}
            </button>
          ))}
        </div>
      ) : null}
      <div className="recipe-results">
        <p role="status">
          {search || tag
            ? `找到 ${recipes.length} 份菜谱 · 共 ${data.recipes.length} 份`
            : `共 ${recipes.length} 份菜谱`}
        </p>
        {search || tag ? (
          <button className="filter-reset" onClick={reset}>
            清除筛选
          </button>
        ) : null}
      </div>
      <div id="recipeGrid" className="recipe-grid">
        {recipes.slice(0, limit).map((recipe) => (
          <RecipeCard
            key={recipe.id}
            recipe={recipe}
            inMenu={menuIds.has(recipe.id)}
            missing={missingById.get(recipe.id) ?? 0}
            scope={state.scope}
            username={username}
          />
        ))}
        {hasMore ? (
          <div ref={sentinel} className="recipe-load-more">
            <button
              className="btn"
              onClick={() => setLimit((value) => value + 40)}
            >
              加载更多菜谱
            </button>
          </div>
        ) : null}
      </div>
      {!data.recipes.length ? (
        <EmptyState
          illustration={<BrandMark />}
          title="还没有菜谱"
          description="记下第一道拿手菜吧，也可以直接让 AI 帮你生成一份。"
        />
      ) : !recipes.length ? (
        <EmptyState
          title="没找到合拍的菜谱"
          description="换个菜名或食材搜搜看，或者先看看全部菜谱。"
        >
          <button className="btn" onClick={reset}>
            查看全部菜谱
          </button>
        </EmptyState>
      ) : null}
    </section>
  );
}
