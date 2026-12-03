import { expect, test } from "bun:test";
import { summarizeAmounts } from "./shopping";

test.each([
  [["2个（约300克）", "1个(约200克)"], "3个（约500克）"],
  [["2个（约0.3千克）", "1只(200g)"], "3个（约0.5千克）"],
  [["200g", "300克"], "500 g"],
  [["1 kg", "300克"], "1.3 kg"],
  [["200ml", "0.3升"], "500 ml"],
  [["1勺", "2勺"], "3勺"],
  [["2个", "2个"], "4个"],
  [["适量", "适量", " 少许 ", "少许"], "适量 + 少许"],
  [["100克", "2勺", "200g", "适量"], "300克 + 2勺 + 适量"],
  [["2个（约300克）", "1个"], "2个（约300克） + 1个"],
  [["100克（切块）", "200克"], "100克（切块） + 200克"],
  [["1-2个", "1个", "1-2个"], "1-2个 + 1个"],
  [["半勺", "1/4勺"], "0.75勺"],
  [[], ""],
] satisfies [string[], string][])(
  "summarizes %j without converting incompatible amounts",
  (amounts, result) => {
    expect(summarizeAmounts(amounts)).toBe(result);
  },
);
