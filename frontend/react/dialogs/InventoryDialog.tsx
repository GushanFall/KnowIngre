import { useEffect, useRef, useState } from "react";
import { useData, useKitchen } from "../data";
import { errorMessage, useFeedback } from "../feedback";
import { categories, isPantry } from "../utils";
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
  const [form, setForm] = useState(() => ({
    name: item?.name || name || "",
    amount: item?.amount || "",
    unit: item?.unit || "",
    category: item?.category || "蔬菜",
  }));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const nameInput = useRef<HTMLInputElement>(null);
  function update(key: keyof typeof form, value: string) {
    setForm((previous) => ({ ...previous, [key]: value }));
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
            <label htmlFor="inventory-category">分类</label>
            <select
              id="inventory-category"
              value={form.category}
              onChange={(event) => update("category", event.target.value)}
            >
              {categories.map((category) => (
                <option key={category}>{category}</option>
              ))}
            </select>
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
                list="unit-suggestions"
                value={form.unit}
                placeholder="g、个、袋…"
                onChange={(event) => update("unit", event.target.value)}
              />
              <datalist id="unit-suggestions">
                {[
                  "g",
                  "kg",
                  "个",
                  "颗",
                  "把",
                  "袋",
                  "盒",
                  "ml",
                  "L",
                  "斤",
                  "瓶",
                ].map((unit) => (
                  <option key={unit} value={unit} />
                ))}
              </datalist>
            </div>
          </div>
        </fieldset>
      </form>
      {error ? <ErrorNotice message={error} /> : null}
    </Modal>
  );
}
