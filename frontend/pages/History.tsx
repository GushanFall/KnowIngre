import {
  preloadHistoryEntryDialog,
  preloadHistoryRecordsDialog,
  preloadRecipeDialog,
} from "../dialog-loaders";
import { useId, useMemo, useState, type CSSProperties } from "react";
import { useData, useKitchen } from "../state/data";
import type { HistoryEntry } from "../types";
import { historyStreak, localDate } from "../lib/utils";
import { PageHeader, EmptyState } from "../components/Controls";
import { Select } from "../components/Select";
import { SlidingIndicator } from "../components/SlidingIndicator";
import { Icon } from "../components/Icon";
import { DishMark } from "../components/DishMark";
import { matchDishStyle } from "../lib/dish-icon";
const recentDateCount = 6;

export default function History() {
  const data = useData();
  const { actions } = useKitchen();
  const items = useMemo(
    () =>
      [...data.history].sort(
        (a, b) => Date.parse(b.cookedAt) - Date.parse(a.cookedAt),
      ),
    [data.history],
  );
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [range, setRange] = useState("30");
  const [selected, setSelected] = useState("");
  const [dateCount, setDateCount] = useState(recentDateCount);
  const dayDetailsId = useId();
  const currentYear = now.getFullYear();
  const today = localDate(now);
  const month = today.slice(0, 7);
  const years = useMemo(
    () =>
      [
        ...new Set([
          currentYear,
          ...items.map((item) => new Date(item.cookedAt).getFullYear()),
        ]),
      ].sort((a, b) => b - a),
    [items, currentYear],
  );
  const metrics = useMemo(
    () =>
      [
        ["累计下厨", items.length, "次烹饪记录"],
        [
          "做过的菜",
          new Set(items.map((item) => item.recipeId || item.recipeName)).size,
          "道不同菜品",
        ],
        [
          "本月下厨",
          items.filter((item) => localDate(item.cookedAt).startsWith(month))
            .length,
          `${Number(month.slice(5))} 月累计`,
        ],
        ["连续下厨", historyStreak(items), "天"],
      ] as const,
    [items, month, today],
  );
  const { daily, months, recentDates } = useMemo(() => {
    const daily = new Map<string, number>();
    const months = Array<number>(12).fill(0);
    for (const item of items) {
      const date = new Date(item.cookedAt);
      if (date.getFullYear() === year) {
        const key = localDate(date);
        daily.set(key, (daily.get(key) || 0) + 1);
        months[date.getMonth()]++;
      }
    }
    return { daily, months, recentDates: [...daily.keys()].sort().reverse() };
  }, [items, year]);
  const start = new Date(year, 0, 1);
  const days = Math.round((+new Date(year + 1, 0, 1) - +start) / 86400000);
  const weeks = Math.ceil((start.getDay() + days) / 7);
  const maxDay = Math.max(1, ...daily.values());
  const cutoff = Math.floor(+now / 60000) * 60000 - 30 * 86400000;
  const { ranked, tagCounts } = useMemo(() => {
    const ranking = new Map<
      string,
      { name: string; recipeId: string | null; count: number }
    >();
    const tags = new Map<string, number>();
    for (const item of items) {
      if (
        range === "year" &&
        new Date(item.cookedAt).getFullYear() !== currentYear
      )
        continue;
      if (range === "30" && Date.parse(item.cookedAt) < cutoff) continue;
      const key = item.recipeId || item.recipeName;
      const old = ranking.get(key) || {
        name: item.recipeName,
        recipeId: item.recipeId,
        count: 0,
      };
      old.count++;
      ranking.set(key, old);
      for (const tag of item.recipeTags.length ? item.recipeTags : ["未分类"])
        tags.set(tag, (tags.get(tag) || 0) + 1);
    }
    return {
      ranked: [...ranking.values()]
        .sort((a, b) => b.count - a.count)
        .slice(0, 10),
      tagCounts: [...tags].sort((a, b) => b[1] - a[1]).slice(0, 8),
    };
  }, [items, range, currentYear, cutoff]);
  const weekStyle = { "--history-weeks": weeks } as CSSProperties;
  return (
    <section id="panel-history">
      <PageHeader
        title="烹饪足迹"
        description="看看餐桌上的日常，如何一点点积累起来"
      >
        <button
          className="btn"
          onPointerEnter={preloadHistoryRecordsDialog}
          onFocus={preloadHistoryRecordsDialog}
          onClick={() => actions.open({ kind: "history-records" })}
        >
          全部记录
        </button>
        <button
          className="btn btn-primary"
          onPointerEnter={preloadHistoryEntryDialog}
          onFocus={preloadHistoryEntryDialog}
          onClick={() => actions.open({ kind: "history-entry" })}
        >
          + 补记一次
        </button>
      </PageHeader>
      <div className="history-metrics">
        {metrics.map(([label, value, hint]) => (
          <div className="history-metric" key={label}>
            <span className="history-metric-label">{label}</span>
            <strong>{value}</strong>
            <small className="history-metric-hint">{hint}</small>
          </div>
        ))}
      </div>
      {!items.length ? (
        <EmptyState
          title="还没有烹饪足迹"
          description="每次点“做完了”，都会在这里留下一笔，慢慢攒成一年的餐桌日记。"
        />
      ) : (
        <>
          <section className="history-section history-calendar-section">
            <div className="history-section-head">
              <div>
                <h3>下厨日历</h3>
                <p>
                  {year} 年共记录{" "}
                  {months.reduce((sum, count) => sum + count, 0)} 次
                </p>
              </div>
              <div className="history-year-select">
                <label htmlFor="history-calendar-year">年份</label>
                <Select
                  compact
                  id="history-calendar-year"
                  label="年份"
                  value={String(year)}
                  options={years.map((value) => ({
                    value: String(value),
                    label: String(value),
                  }))}
                  onChange={(value) => {
                    setYear(Number(value));
                    setSelected("");
                    setDateCount(recentDateCount);
                  }}
                />
              </div>
            </div>
            <div className="history-calendar-scroll">
              <div className="history-calendar-grid" style={weekStyle}>
                <div className="history-months">
                  {months.map((_, month) => (
                    <span
                      key={month}
                      style={{
                        gridColumn:
                          Math.floor(
                            (start.getDay() +
                              Math.round(
                                (+new Date(year, month, 1) - +start) / 86400000,
                              )) /
                              7,
                          ) + 1,
                      }}
                    >
                      {month + 1}月
                    </span>
                  ))}
                </div>
                <div className="history-calendar-row">
                  <div className="history-weekdays">
                    {["日", "", "二", "", "四", "", "六"].map(
                      (label, index) => (
                        <span key={index}>{label}</span>
                      ),
                    )}
                  </div>
                  <div
                    className="history-heatmap"
                    role="group"
                    aria-label={`${year} 年烹饪日历`}
                  >
                    {Array.from({ length: days }, (_, index) => {
                      const date = new Date(year, 0, index + 1);
                      const key = localDate(date);
                      const count = daily.get(key) || 0;
                      const style = {
                        gridColumn:
                          Math.floor((start.getDay() + index) / 7) + 1,
                        gridRow: date.getDay() + 1,
                      };
                      return count ? (
                        <button
                          key={key}
                          className={`history-heat-cell level-${Math.max(1, Math.ceil((count / maxDay) * 4))}${selected === key ? " selected" : ""}`}
                          style={style}
                          title={`${key}，做了 ${count} 道菜`}
                          aria-label={`${key}，做了 ${count} 道菜`}
                          aria-pressed={selected === key}
                          onClick={() => setSelected(key)}
                        >
                          <span>{count}</span>
                        </button>
                      ) : (
                        <span
                          key={key}
                          className="history-heat-cell level-0"
                          style={style}
                          aria-hidden="true"
                        />
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
            <p className="history-calendar-hint">
              左右滑看全年，点亮的日子点一下就能翻看当天做了什么
            </p>
            <div className="history-legend">
              <span>少</span>
              {[0, 1, 2, 3, 4].map((value) => (
                <i className={`level-${value}`} key={value} />
              ))}
              <span>多</span>
            </div>
            {recentDates.length ? (
              <div className="history-recent-dates">
                <h4>近期开火的日子</h4>
                <div
                  className="history-date-grid"
                  role="group"
                  aria-label="按日期查看烹饪记录"
                >
                  {recentDates.slice(0, dateCount).map((date) => (
                    <button
                      key={date}
                      type="button"
                      className="btn history-date"
                      aria-pressed={selected === date}
                      aria-controls={
                        selected === date ? dayDetailsId : undefined
                      }
                      onClick={() => setSelected(date)}
                    >
                      <time dateTime={date}>
                        {date.slice(5).replace("-", "月")}日
                      </time>
                      <span>{daily.get(date)} 次</span>
                    </button>
                  ))}
                </div>
                {recentDates.length > dateCount ? (
                  <button
                    type="button"
                    className="btn history-more-dates"
                    onClick={() =>
                      setDateCount((count) => count + recentDateCount)
                    }
                  >
                    显示更多日期
                  </button>
                ) : null}
              </div>
            ) : null}
          </section>
          {selected ? (
            <section
              id={dayDetailsId}
              className="history-section"
              aria-label={`${selected} 的下厨记录`}
            >
              <div className="history-section-head">
                <h3>{selected} 的下厨记录</h3>
                <button className="btn btn-sm" onClick={() => setSelected("")}>
                  收起当天
                </button>
              </div>
              <Timeline
                items={items.filter(
                  (item) => localDate(item.cookedAt) === selected,
                )}
              />
            </section>
          ) : null}
          <section className="history-section history-monthly-section">
            <div className="history-section-head">
              <div>
                <h3>月度趋势</h3>
                <p>{year} 年每月下厨次数</p>
              </div>
            </div>
            <div className="history-monthly-scroll">
              <div className="history-monthly-chart">
                {months.map((count, month) => (
                  <div
                    className="history-month-column"
                    key={month}
                    aria-label={`${month + 1}月，${count}次`}
                  >
                    <strong>{count || ""}</strong>
                    <div className="history-month-track">
                      {count > 0 ? (
                        <span
                          style={{
                            height: `${Math.max(8, (count / Math.max(1, ...months)) * 100)}%`,
                          }}
                        />
                      ) : null}
                    </div>
                    <small>{month + 1}月</small>
                  </div>
                ))}
              </div>
            </div>
          </section>
          <div className="history-analysis-toolbar">
            <div>
              <strong>统计时段</strong>
              <span>下方“最常做的菜”和“口味偏好”按此时段统计</span>
            </div>
            <div
              className="history-range sliding-control"
              role="group"
              aria-label="图表统计范围"
            >
              <SlidingIndicator activeKey={range} />
              {[
                ["30", "近 30 天"],
                ["year", "今年"],
                ["all", "全部"],
              ].map(([value, label]) => (
                <button
                  key={value}
                  className={`history-range-btn${range === value ? " active" : ""}`}
                  aria-pressed={range === value}
                  onClick={() => setRange(value)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="history-charts">
            <section className="history-section">
              <div className="history-section-head">
                <h3>最常做的菜</h3>
              </div>
              <div className="history-ranking">
                {ranked.map((item, index) => (
                  <div
                    className="history-rank-row"
                    key={item.recipeId || item.name}
                  >
                    <span className="history-rank-index">{index + 1}</span>
                    <button
                      className="history-rank-name"
                      disabled={
                        !data.recipes.some(
                          (recipe) => recipe.id === item.recipeId,
                        )
                      }
                      onPointerEnter={preloadRecipeDialog}
                      onFocus={preloadRecipeDialog}
                      onClick={() =>
                        actions.open({ kind: "recipe", id: item.recipeId! })
                      }
                    >
                      {item.name}
                    </button>
                    <div className="history-rank-track">
                      <span
                        style={{
                          width: `${(item.count / (ranked[0]?.count || 1)) * 100}%`,
                        }}
                      />
                    </div>
                    <strong>{item.count} 次</strong>
                  </div>
                ))}
                {!ranked.length ? (
                  <p className="history-chart-empty">
                    这段时间还没留下下厨记录
                  </p>
                ) : null}
              </div>
            </section>
            <section className="history-section">
              <div className="history-section-head">
                <h3>口味偏好</h3>
              </div>
              <div className="history-tags-chart">
                {tagCounts.map(([tag, count]) => (
                  <div className="history-tag-row" key={tag}>
                    <div className="history-tag-label">
                      <span>{tag}</span>
                      <strong>{count}</strong>
                    </div>
                    <div className="history-tag-track">
                      <span
                        style={{
                          width: `${(count / (tagCounts[0]?.[1] || 1)) * 100}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
                {!tagCounts.length ? (
                  <p className="history-chart-empty">
                    这段时间还没留下口味记录
                  </p>
                ) : null}
              </div>
            </section>
          </div>
          <section className="history-section history-recent">
            <div className="history-section-head">
              <h3>最近做过</h3>
              <button
                className="btn btn-sm"
                onPointerEnter={preloadHistoryRecordsDialog}
                onFocus={preloadHistoryRecordsDialog}
                onClick={() => actions.open({ kind: "history-records" })}
              >
                查看全部记录
              </button>
            </div>
            <Timeline items={items.slice(0, 8)} />
          </section>
        </>
      )}
    </section>
  );
}
function Timeline({ items }: { items: HistoryEntry[] }) {
  const data = useData();
  const { state, actions } = useKitchen();
  return (
    <div className="history-timeline">
      {items.map((item) => {
        const { kind, tone } = matchDishStyle({
          name: item.recipeName,
          tags: item.recipeTags,
        });
        return (
          <article className="history-timeline-item" key={item.id}>
            <DishMark kind={kind} tone={tone} />
            <div className="history-timeline-main">
              <div className="history-timeline-title">
                <button
                  type="button"
                  className="plain-button"
                  title={item.recipeName}
                  disabled={
                    !data.recipes.some((recipe) => recipe.id === item.recipeId)
                  }
                  onPointerEnter={preloadRecipeDialog}
                  onFocus={preloadRecipeDialog}
                  onClick={() =>
                    actions.open({ kind: "recipe", id: item.recipeId! })
                  }
                >
                  {item.recipeName}
                </button>
                {state.scope === "family" ? (
                  <small title={item.username || undefined}>
                    {item.username || "历史记录"}
                  </small>
                ) : null}
              </div>
            </div>
            {item.notes.trim() ? (
              <p className="history-timeline-note" title={item.notes}>
                {item.notes}
              </p>
            ) : null}
            <time className="history-timeline-date" dateTime={item.cookedAt}>
              {new Date(item.cookedAt).toLocaleDateString("zh-CN", {
                month: "short",
                day: "numeric",
              })}
            </time>
            <button
              type="button"
              className="history-icon-button"
              aria-label={`编辑${item.recipeName}的做菜记录`}
              onPointerEnter={preloadHistoryEntryDialog}
              onFocus={preloadHistoryEntryDialog}
              onClick={() =>
                actions.open({ kind: "history-entry", entry: item })
              }
            >
              <Icon name="edit" />
            </button>
          </article>
        );
      })}
    </div>
  );
}
