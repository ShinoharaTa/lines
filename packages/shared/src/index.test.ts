import { expect, test } from "vitest";
import * as shared from "./index";

test("shared を読み込める", () => {
	expect(shared).toBeDefined();
});
