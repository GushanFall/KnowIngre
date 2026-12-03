import { preloadInventoryDialog, preloadRecipeDialog } from "../dialog-loaders";
import { normalizeIngredientKey } from "../../shared/unit-conversion";
import { useId, useMemo, useState } from "react";
import { useData, useKitchen } from "../state/data";
import { useFeedback } from "../state/feedback";
import {
  categories,
  inventoryNameIndex,
  isLowStock,
  isPantry,
  isSeasoning,
  missingIngredients,
} from "../lib/utils";
import { AsyncButton, EmptyState, PageHeader } from "../components/Controls";
import { DishMark } from "../components/DishMark";
import { matchDishStyle } from "../lib/dish-icon";
import { Icon } from "../components/Icon";
export default function Inventory() {
  const data = useData();
  const { actions } = useKitchen();
  const { confirm } = useFeedback();
  const [expanded, setExpanded] = useState(false);
  const recommendationsId = useId();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [showSeasonings, setShowSeasonings] = useState(
    () => localStorage.getItem("knowingre_inventory_show_seasonings") === "1",
  );
  const [dismissed, setDismissed] = useState(
    () => sessionStorage.getItem("knowingre_low_dismissed") || "",
  );
  const low = useMemo(
    () => data.inventory.filter(isLowStock),
    [data.inventory],
  );
  const lowKey = low
    .map((item) => item.id)
    .sort()
    .join(",");
  const query = search.trim().toLowerCase();
  const filtered = data.inventory.filter(
    (item) =>
      (!search || item.name.toLowerCase().includes(query)) &&
      (category === "low"
        ? isLowStock(item)
        : category === "调料"
          ? isPantry(item.category)
          : category !== "all"
            ? item.category === category
            : search || showSeasonings || !isPantry(item.category)),
  );
  const counts = useMemo(() => {
    const result = Object.fromEntries(
      categories.map((category) => [category, 0]),
    );
    for (const item of data.inventory) {
      const name = isPantry(item.category) ? "调料" : item.category;
      if (Object.hasOwn(result, name)) result[name]++;
    }
    return result;
  }, [data.inventory]);
  const seasoningCount = counts["调料"];
  const inventory = useMemo(
    () => inventoryNameIndex(data.inventory),
    [data.inventory],
  );
  const matches = useMemo(
    () =>
      data.recipes
        .map((recipe) => {
          const missing = [
            ...new Map(
              missingIngredients(recipe, inventory).map((item) => [
                normalizeIngredientKey(item.name),
                item,
              ]),
            ).values(),
          ];
          return {
            recipe,
            count: missing.length,
            missing: missing.filter((item) => !isSeasoning(item.name)),
            seasonings: missing.filter((item) => isSeasoning(item.name)),
          };
        })
        .filter(({ count }) => count <= 2)
        .sort((a, b) => a.count - b.count),
    [data.recipes, inventory],
  );
  const visibleMatches = expanded ? matches : matches.slice(0, 4);
  return (
    <section id="panel-inventory">
      <PageHeader
        title="食材库存"
        description="盘一盘手头现有食材，顺便看看能直接做什么菜"
      >
        <button
          className="btn btn-primary"
          onPointerEnter={preloadInventoryDialog}
          onFocus={preloadInventoryDialog}
          onClick={() => actions.open({ kind: "inventory" })}
        >
          + 添加食材
        </button>
      </PageHeader>
      <div className="inventory-layout">
        <div className="inventory-left">
          <div className="section-head">
            <h3>现有食材</h3>
            <span className="section-count">
              {data.inventory.length - (!showSeasonings ? seasoningCount : 0)}{" "}
              种
              {!showSeasonings && seasoningCount
                ? `，另有 ${seasoningCount} 种调料`
                : ""}
            </span>
          </div>
          <div className="inv-controls">
            <div className="search-wrapper">
              <Icon name="search" className="search-icon" />
              <input
                className="search-input"
                aria-label="搜索食材"
                placeholder="搜索食材名…"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <div
              className="inv-filter-chips"
              role="group"
              aria-label="库存分类"
            >
              <button
                className={`inv-chip${category === "all" ? " inv-chip--active" : ""}`}
                aria-pressed={category === "all"}
                onClick={() => setCategory("all")}
              >
                全部{" "}
                {data.inventory.length - (!showSeasonings ? seasoningCount : 0)}
              </button>
              {seasoningCount ? (
                <button
                  className="inv-chip inv-chip--toggle"
                  aria-pressed={showSeasonings}
                  onClick={() => {
                    const value = !showSeasonings;
                    setShowSeasonings(value);
                    localStorage.setItem(
                      "knowingre_inventory_show_seasonings",
                      value ? "1" : "0",
                    );
                    if (!value && category === "调料") setCategory("all");
                  }}
                >
                  {showSeasonings ? "隐藏调料" : "显示调料"} {seasoningCount}
                </button>
              ) : null}
              {low.length ? (
                <button
                  className={`inv-chip inv-chip--danger${category === "low" ? " inv-chip--active" : ""}`}
                  aria-pressed={category === "low"}
                  onClick={() => setCategory("low")}
                >
                  低库存 {low.length}
                </button>
              ) : null}
              {categories
                .filter((name) => counts[name])
                .map((name) => (
                  <button
                    key={name}
                    className={`inv-chip${category === name ? " inv-chip--active" : ""}`}
                    aria-pressed={category === name}
                    onClick={() => setCategory(name)}
                  >
                    {name} {counts[name]}
                  </button>
                ))}
            </div>
          </div>
          {low.length &&
          lowKey !== dismissed &&
          category === "all" &&
          !search ? (
            <div className="low-stock-banner" role="status">
              <span className="low-stock-banner__label">
                <Icon name="warning" />
                低库存（{low.length}）
              </span>
              {low.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="inv-chip low-stock-banner__item"
                  title={item.name}
                  onPointerEnter={preloadInventoryDialog}
                  onFocus={preloadInventoryDialog}
                  onClick={() =>
                    actions.open({ kind: "inventory", id: item.id })
                  }
                >
                  {item.name}
                </button>
              ))}
              <button
                className="low-stock-banner__close"
                aria-label="收起低库存提醒"
                onClick={() => {
                  setDismissed(lowKey);
                  sessionStorage.setItem("knowingre_low_dismissed", lowKey);
                }}
              >
                <Icon name="xmark" />
              </button>
            </div>
          ) : null}
          <div className="inventory-list">
            {filtered.map((item) => {
              const lowStock = isLowStock(item);
              const amount = item.unit
                ? `${item.amount} ${item.unit}`
                : item.amount;
              return (
                <article
                  className={`inv-item${lowStock ? " inv-item--low" : ""}`}
                  key={item.id}
                >
                  <div className="inv-meta">
                    <div className="inv-name-row">
                      <span className="inv-name" title={item.name}>
                        {item.name}
                      </span>
                      {lowStock ? (
                        <span className="low-badge">低库存</span>
                      ) : null}
                    </div>
                    <div className="inv-actions">
                      <button
                        className="inv-edit-btn"
                        aria-label={`编辑${item.name}`}
                        onPointerEnter={preloadInventoryDialog}
                        onFocus={preloadInventoryDialog}
                        onClick={() =>
                          actions.open({ kind: "inventory", id: item.id })
                        }
                      >
                        <Icon name="edit" />
                      </button>
                      <AsyncButton
                        className="inv-del-btn"
                        pendingContent={<Icon name="clock" />}
                        aria-label={`删除${item.name}`}
                        onClick={async () => {
                          if (
                            await confirm({
                              title: "删除食材",
                              message: `要把「${item.name}」从库存里移掉吗？`,
                              confirmText: "删除",
                            })
                          )
                            await actions.write(
                              `/api/inventory/${item.id}`,
                              "DELETE",
                            );
                        }}
                      >
                        <Icon name="trash" />
                      </AsyncButton>
                    </div>
                  </div>
                  <div className="inv-info">
                    <span className="inv-amount" title={amount}>
                      {amount}
                    </span>
                    <span
                      className="inv-category"
                      title={item.category || "其他"}
                      data-category={
                        isPantry(item.category) ? "调料" : item.category
                      }
                    >
                      {item.category || "其他"}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
          {!filtered.length ? (
            <EmptyState
              title={
                data.inventory.length
                  ? "没搜到这项食材"
                  : "冰箱还空着，先记几样常备食材吧"
              }
            />
          ) : null}
        </div>
        <div className="inventory-right">
          <div className="section-head">
            <h3>现在就能做</h3>
          </div>
          <div className="matchable-recipes" id={recommendationsId}>
            {visibleMatches.map(({ recipe, count, missing, seasonings }) => {
              const inMenu = data.todayMenu.includes(recipe.id);
              const { kind, tone } = matchDishStyle(recipe);
              return (
                <article
                  className={`match-card${count ? " partial" : ""}`}
                  key={recipe.id}
                >
                  <div className="match-header">
                    <DishMark kind={kind} tone={tone} />
                    <button
                      className="match-name plain-button"
                      onPointerEnter={preloadRecipeDialog}
                      onFocus={preloadRecipeDialog}
                      onClick={() =>
                        actions.open({ kind: "recipe", id: recipe.id })
                      }
                    >
                      {recipe.name}
                    </button>
                    <span
                      className={`match-badge ${count ? "partial" : "ready"}`}
                    >
                      {count ? `只差 ${count} 样` : "材料齐了"}
                    </span>
                  </div>
                  {missing.length ? (
                    <p className="match-missing">
                      还差：{missing.map((item) => item.name).join("、")}
                    </p>
                  ) : null}
                  {seasonings.length ? (
                    <p className="match-missing">
                      另需调料：{seasonings.map((item) => item.name).join("、")}
                    </p>
                  ) : null}
                  <AsyncButton
                    className={`btn btn-xs${inMenu ? "" : " btn-primary"}`}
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
                </article>
              );
            })}
          </div>
          {matches.length > 4 ? (
            <button
              type="button"
              className="btn btn-ghost inventory-more-recipes"
              aria-expanded={expanded}
              aria-controls={recommendationsId}
              onClick={() => setExpanded((value) => !value)}
            >
              {expanded ? "收起" : `展开其余 ${matches.length - 4} 道`}
            </button>
          ) : null}
          {!matches.length ? (
            <EmptyState
              title={
                data.recipes.length ? "暂时还没凑齐能做的菜" : "还没有菜谱"
              }
              description="多记几样手头食材或菜谱，材料快齐的菜就会出现在这里。"
            />
          ) : null}
        </div>
      </div>
    </section>
  );
}
