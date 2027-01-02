import "../src/app/app.css";
import { COLLECTION_STATE, CollectionPage, PAGE_FRAME, TabBar, Toolbar } from "@repo/ui";
import { act, createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { expect, onTestFinished, test } from "vitest";

Object.assign(document.documentElement.dataset, { uiProfile: "web", uiDensity: "compact" });

test("a page's tab bar spans the page and its chosen tab ends on the bar's rule", () => {
  const page = document.body.appendChild(document.createElement("div"));
  const root = createRoot(page);

  onTestFinished(() => {
    act(() => root.unmount());
    page.remove();
  });

  act(() =>
    root.render(
      h(CollectionPage, {
        frame: PAGE_FRAME.TOOLBAR,
        label: "Automations",
        toolbar: h(Toolbar, { title: "Automations" }),
        tabs: h(TabBar, {
          label: "Show",
          items: [
            { value: "list", label: "Automations" },
            { value: "runs", label: "Runs" },
          ],
          value: "list",
          onChange: () => {},
        }),
        state: COLLECTION_STATE.READY,
        loadingLabel: "Reading automations",
        children: h("p", null, "Row"),
      }),
    ),
  );

  const element = (selector: string) => {
    const found = page.querySelector(selector);

    if (found === null) throw new Error(`Nothing drawn for ${selector}`);

    return found;
  };

  const bar = element(".ui-tab-bar");
  const rule = Number.parseFloat(getComputedStyle(bar).borderBottomWidth);
  const box = bar.getBoundingClientRect();

  expect(rule).toBe(1);
  expect(box.width).toBe(element(".ui-collection-page").getBoundingClientRect().width);
  expect(element('[aria-checked="true"]').getBoundingClientRect().bottom).toBe(box.bottom - rule);
});
