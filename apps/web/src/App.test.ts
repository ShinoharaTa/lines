import { expect, test } from "vitest";
import { App } from "./App";

test("App を読み込める", () => {
	expect(App).toBeTypeOf("function");
});
