import { useEffect, useRef, useState } from "react";
import { useData, useKitchen } from "../state/data";
import { errorMessage, useFeedback } from "../state/feedback";
import { categories, isPantry } from "../lib/utils";
import {
  categoryUnitPresets,
  inferIngredientDefaults,
} from "../lib/ingredient-defaults";
import { Select } from "../components/Select";
import { Modal } from "../components/Modal";
import { ErrorNotice } from "../components/Controls";
export default function InventoryDialog({
  id,
  name,
}: {
  id?: string;
  name?: string;
}) {
  const data = useData();
  const { actions } = useKitchen();
  const { notify, confirm } = useFeedback();
  const item = data.inventory.find((item) => item.id === id);
  const [storedForm, setForm] = useState(() => ({
    name: item?.name || name || "",
    amount: item?.amount || "",
    unit: item?.unit || "",
    category: item?.category || "蔬菜",
  }));
  const [manualDefaults, setManualDefaults] = useState(!!id);
  const inference = manualDefaults
    ? null
    : inferIngredientDefaults(storedForm.name);
  const form = inference ? { ...storedForm, ...inference } : storedForm;
  const categoryOptions = [...new Set([...categories, form.category])].map(
    (value) => ({ value, label: value }),
  );
  const presets = categoryUnitPresets(form.category);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const nameInput = useRef<HTMLInputElement>(null);
  function update(key: keyof typeof form, value: string) {
    if (key === "unit" || key === "category") {
      setManualDefaults(true);
      setForm({ ...form, [key]: value });
    } else {
      setForm((previous) => ({ ...previous, [key]: value }));
    }
    setDirty(true);
  }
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
  async function close() {
    if (busy) return;
    if (
      !dirty ||
      (await confirm({
        title: "放弃修改",
        message: "食材信息还没保存，确定直接关闭吗？",
        confirmText: "放弃",
      }))
    )
      actions.close();
  }
  async function save() {
    if (busy) return;
    const name = form.name.trim();
    if (!name) {
      setError("请输入食材名称");
      nameInput.current?.focus();
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await actions.write<{ merged?: boolean }>(
        id ? `/api/inventory/${id}` : "/api/inventory",
        id ? "PUT" : "POST",
        { ...form, name },
      );
      setDirty(false);
      actions.close();
      notify(
        result.merged ? "已自动合并到同名同单位的库存里" : "食材已保存",
        "success",
      );
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={id ? "编辑食材" : "添加食材"}
      onClose={() => void close()}
      footer={
        <>
          <button className="btn" disabled={busy} onClick={() => void close()}>
            取消
          </button>
          <button
            className="btn btn-primary"
            form="inventory-form"
            type="submit"
            disabled={busy}
          >
            {busy ? "保存中…" : "保存"}
          </button>
        </>
      }
    >
      <form
        id="inventory-form"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <fieldset disabled={busy} className="form-fields">
          <div className="form-group">
            <label htmlFor="inventory-name">食材名称</label>
            <input
              id="inventory-name"
              ref={nameInput}
              required
              maxLength={100}
              placeholder="例如：番茄、五花肉、生抽"
              value={form.name}
              onChange={(event) => update("name", event.target.value)}
            />
          </div>
          <div className="form-group">
            <div className="form-label-row">
              <label htmlFor="inventory-category">分类</label>
              <span className="inventory-defaults-hint" role="status">
                {inference ? "已按食材自动匹配分类与单位" : ""}
              </span>
            </div>
            <Select
              id="inventory-category"
              label="分类"
              value={form.category}
              options={categoryOptions}
              onChange={(value) => update("category", value)}
              disabled={busy}
            />
          </div>
          <div className="form-row">
            <div className="form-group">
              <label htmlFor="inventory-amount">数量</label>
              <input
                id="inventory-amount"
                value={form.amount}
                placeholder={
                  isPantry(form.category)
                    ? "例如：常备、半瓶"
                    : "例如：500、3、半袋"
                }
                onChange={(event) => update("amount", event.target.value)}
              />
            </div>
            <div className="form-group">
              <label htmlFor="inventory-unit">单位</label>
              <input
                id="inventory-unit"
                value={form.unit}
                placeholder="g、个、袋…"
                onChange={(event) => update("unit", event.target.value)}
              />
              <div
                className="inventory-unit-presets"
                role="group"
                aria-label="常用单位"
              >
                {presets.map((unit) => (
                  <button
                    className="inv-chip"
                    type="button"
                    key={unit}
                    aria-pressed={form.unit === unit}
                    onClick={() => update("unit", unit)}
                  >
                    {unit}
                  </button>
                ))}
                {isPantry(form.category) ? (
                  <button
                    className="inv-chip"
                    type="button"
                    aria-pressed={form.amount === "常备" && !form.unit}
                    onClick={() => {
                      setManualDefaults(true);
                      setForm({ ...form, amount: "常备", unit: "" });
                      setDirty(true);
                    }}
                  >
                    常备
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        </fieldset>
      </form>
      {error ? <ErrorNotice message={error} /> : null}
    </Modal>
  );
}
