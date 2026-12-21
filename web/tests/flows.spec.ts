import { test, expect, Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

const btn = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });

async function confirm(p: Page) {
  await btn(p, "Confirm").click();
  await expect(p.getByRole("dialog")).toHaveCount(0);
}

async function save(p: Page) {
  await btn(p, "Preview changes").click();
  await confirm(p);
}

async function nav(p: Page, label: string) {
  await p.locator("header.topnav").waitFor({ state: "visible" });
  const pill = p.locator("nav.pillnav");
  if (await pill.isVisible()) {
    await pill.getByRole("button", { name: label }).click();
  } else {
    await btn(p, "Toggle navigation").click();
    await p.locator("aside nav button").filter({ hasText: label }).click();
  }
  await expect(p.locator('header nav [aria-current="page"]')).toContainText(
    label,
  );
}

async function addTimeOff(
  p: Page,
  personId: string,
  day: string,
  kind = "Leave",
  start?: string,
  finish?: string,
) {
  await nav(p, "Availability");
  await btn(p, "Time off").click();
  await btn(p, "Add time off").click();
  const dialog = p.getByRole("dialog");
  await dialog
    .getByRole("combobox", { name: "Employee" })
    .selectOption(personId);
  await dialog.getByRole("combobox", { name: "Type" }).selectOption(kind);
  await dialog.getByLabel("Start date").fill(day);
  if (start && finish) {
    await dialog.getByLabel(/All day/).uncheck();
    await dialog.getByLabel("Start time").fill(start);
    await dialog.getByLabel("End time").fill(finish);
  }
  await save(p);
}

async function openRiverDay(p: Page, day = "2027-01-11") {
  await nav(p, "Coverage");
  await btn(p, "Clear filters").click();
  await p.getByLabel("Day", { exact: true }).selectOption(day);
  await p.getByLabel("All brands").selectOption("river");
}

test("view mode, manager edits, logout and sign-in on the same workspace", async ({
  page: p,
}) => {
  await p.goto("/");
  const footer = p.locator(".auditbar");
  await expect(footer).toContainText("View mode");
  await expect(footer).toContainText("Last update");
  await nav(p, "Availability");
  await expect(btn(p, "Add time off")).toHaveCount(0);
  await expect(p.getByRole("button", { name: /^Edit / })).toHaveCount(0);
  await btn(p, "Holidays").click();
  await expect(btn(p, "Sync India holidays")).toHaveCount(0);
  await nav(p, "Monthly roster");
  await expect(btn(p, "Regenerate")).toHaveCount(0);
  await expect(btn(p, "Finalise")).toHaveCount(0);
  await expect(btn(p, "Export")).toBeVisible();
  await btn(p, "Rahul Mehta 11 Jan 2 duties").click();
  const dialog = p.getByRole("dialog");
  await expect(dialog).toContainText("River");
  await expect(
    dialog.getByRole("button", { name: /^(Edit|Add|Assign |Remove)/ }),
  ).toHaveCount(0);
  await btn(p, "Close").click();
  await openRiverDay(p);
  await btn(p, "Recheck").click();
  await expect(p.locator(".summary")).toContainText("2/2");
  await btn(p, "Sign in to edit").click();
  await btn(p, "Create account").click();
  const password = randomUUID();
  await dialog.getByLabel("Full name").fill("Review Manager");
  await dialog.getByLabel("Work email").fill("review@example.com");
  await dialog.getByLabel("Password").fill(password);
  await btn(p, "Create & sign in").click();
  await expect(dialog).toHaveCount(0);
  await addTimeOff(p, "rahul", "2027-01-11");
  await expect(footer).toContainText("Last updated by Review Manager");
  await footer.getByRole("button").click();
  await expect(dialog).toContainText("Updates (1)");
  await dialog.locator("footer").getByText("Close").click();
  await btn(p, "Operations Manager profile").click();
  await p.getByRole("menu").getByText("Sign out").click();
  await expect(footer).toContainText("View mode");
  await expect(footer).toContainText("IST");
  await expect(footer).not.toContainText("Review Manager");
  await expect(btn(p, "Add time off")).toHaveCount(0);
  await p.setViewportSize({ width: 390, height: 844 });
  await footer.getByText("Sign in").click();
  await dialog.getByLabel("Work email").fill("review@example.com");
  await dialog.getByLabel("Password").fill(password);
  await dialog.locator("form").getByRole("button", { name: "Sign in" }).click();
  await expect(btn(p, "Add time off")).toBeVisible();
  await btn(p, "Toggle navigation").click();
  await p.locator("aside").getByText("Sign out").click();
  await expect(footer).toContainText("View mode");
  await expect(btn(p, "Add time off")).toHaveCount(0);
  expect(
    await p.locator("body").evaluate((el) => el.scrollWidth),
  ).toBeLessThanOrEqual(390);
});

test("deep links, filters, history and client-side navigation", async ({
  page: p,
}) => {
  await p.goto("/coverage?month=2027-01&brand=river");
  await expect(p.getByLabel("All brands")).toHaveValue("river");
  await p.getByLabel("Day", { exact: true }).selectOption("2027-01-11");
  await expect(p.locator(".summary")).toContainText("2/2");
  await p.reload();
  await expect(p.getByLabel("Day", { exact: true })).toHaveValue("2027-01-11");
  const header = await p.locator("header.topnav").elementHandle();
  await nav(p, "People & pods");
  await expect(p).toHaveURL(/\/people\?/);
  await btn(p, "Pods").click();
  await expect(p).toHaveURL(/tab=pods/);
  await p.goBack();
  await expect(p.locator(".summary")).toContainText("2/2");
  await p.goForward();
  await expect(p).toHaveURL(/people\?.*tab=pods/);
  await nav(p, "Coverage");
  await expect(p.getByLabel("All brands")).toHaveValue("river");
  expect(await header?.evaluate((el) => el.isConnected)).toBe(true);
  await btn(p, "Next month").click();
  await expect(p.locator(".state")).toHaveText("Not generated");
  await expect(p.getByLabel("Day", { exact: true })).toHaveValue("");
  await expect(p.getByLabel("All brands")).toHaveValue("river");
  for (const route of [
    "overview",
    "roster",
    "people",
    "brands",
    "availability",
  ]) {
    await p.goto("/" + route + "?month=2027-02");
    await expect(p.getByLabel("Select month")).toHaveValue("2027-02");
    await expect(p.locator(".pagepane")).toBeVisible();
  }
  await p.goto("/people?month=invalid&tab=unknown");
  await expect(p.getByLabel("Select month")).toHaveValue("2027-01");
  await expect(btn(p, "Employees")).toBeVisible();
  await p.getByLabel("Search").pressSequentially("Rahul");
  await expect(p.getByLabel("Search")).toHaveValue("Rahul");
  await expect(p).toHaveURL(/search=Rahul/);
});

test.describe("Manager workspace", () => {
  test.beforeEach(async ({ page: p }) => {
    await p.request.get("/api/auth/me");
    const registration = await p.request.post("/api/auth/register", {
      data: {
        name: "Test Manager",
        email: "manager@example.com",
        password: randomUUID(),
      },
    });
    expect(registration.ok()).toBeTruthy();
    await p.goto("/");
    await expect(p.getByText("811 of 811 positions")).toBeVisible();
    await expect(p.locator(".auditbar")).toContainText("View activity log");
  });

  test("leave, individual repairs, reload and dashboard counts", async ({
    page: p,
  }) => {
    await openRiverDay(p);
    const counts = p.locator(".summary");
    await expect(counts).toContainText("2/2");

    await addTimeOff(p, "rahul", "2027-01-11");
    await openRiverDay(p);
    await expect(counts).toContainText("0/2");

    await p.reload();
    await expect(counts).toContainText("0/2");
    await nav(p, "Overview");
    await expect(p.getByText("809 of 811 positions")).toBeVisible();

    await openRiverDay(p);
    for (const time of ["09:00", "14:00"]) {
      await p
        .getByRole("row")
        .filter({ hasText: "River" })
        .filter({ hasText: time })
        .getByText("Resolve")
        .click();
      await btn(p, "Assign Priya").click();
      await confirm(p);
      await expect(counts).toContainText(time === "09:00" ? "1/2" : "2/2");
    }
    await p.reload();
    await openRiverDay(p);
    await expect(btn(p, "Priya Sharma")).toHaveCount(2);
  });

  test("busy replacement on mobile and no page overflow", async ({
    page: p,
  }) => {
    await p.setViewportSize({ width: 390, height: 844 });
    await addTimeOff(p, "priya", "2027-01-11", "Unavailable", "11:00", "15:00");
    await addTimeOff(p, "rahul", "2027-01-11");
    await openRiverDay(p);
    await expect(p.getByText("No qualified replacement available")).toHaveCount(
      2,
    );
    await btn(p, "Resolve").first().click();
    await expect(btn(p, "Assign Priya")).toHaveCount(0);
    await expect(
      p.getByText("Priya Sharma · Unavailable").last(),
    ).toBeVisible();
    await btn(p, "Close").click();

    for (const screen of [
      "Monthly roster",
      "Coverage",
      "People & pods",
      "Brands & rules",
      "Availability",
      "Overview",
    ]) {
      await nav(p, screen);
      expect(
        await p.locator("body").evaluate((el) => el.scrollWidth),
      ).toBeLessThanOrEqual(390);
    }
  });

  test("company, pod, employee, brand and process show River on the 11th", async ({
    page: p,
  }) => {
    await btn(p, "View roster").click();
    for (const tab of ["Company", "Pod", "Employee", "Brand", "Process"]) {
      await btn(p, tab).click();
      await p.getByLabel("Day", { exact: true }).selectOption("2027-01-11");
      if (tab === "Employee") {
        await p.getByLabel("Select employee").selectOption("rahul");
        await expect(p.locator(".agenda")).toContainText(
          "River · CS · 09:00–13:00",
        );
      } else if (["Company", "Pod"].includes(tab)) {
        await btn(p, "Rahul Mehta 11 Jan 2 duties").click();
        await expect(p.getByRole("dialog")).toContainText(
          "River · CS · 09:00–13:00",
        );
        await btn(p, "Close").click();
      } else {
        if (tab === "Brand")
          await p.getByLabel("All brands").selectOption("river");
        if (tab === "Process")
          await p.getByLabel("All processes").selectOption("CS");
        const row = p
          .getByRole("row")
          .filter({ hasText: "River" })
          .filter({ hasText: "CS" });
        await expect(row).toContainText("Rahul Mehta");
        await expect(row).toContainText("09:00–13:00");
      }
    }
  });

  test("create, edit, rule preview, finalise, next month and API recovery", async ({
    page: p,
  }) => {
    await nav(p, "People & pods");
    await btn(p, "Add employee").click();
    const dialog = p.getByRole("dialog");
    await dialog.getByLabel("Name").fill("Test Employee");
    await dialog
      .getByRole("combobox", { name: "Pod", exact: true })
      .selectOption("0");
    await save(p);
    await btn(p, "Edit Test Employee").click();
    await dialog.getByLabel("Active").uncheck();
    await save(p);
    await expect(
      p.getByRole("row").filter({ hasText: "Test Employee" }),
    ).toContainText("Archived");

    await nav(p, "Brands & rules");
    await btn(p, "Day rules").click();
    await btn(p, "Add day rule").click();
    await dialog.getByLabel("Date", { exact: true }).fill("2027-01-12");
    await dialog
      .getByRole("combobox", { name: "Service" })
      .selectOption("grove-CS");
    await dialog.getByLabel("Minimum staff").fill("3");
    await save(p);
    await btn(p, "Edit 2027-01-12").click();
    await dialog.getByLabel("Minimum staff").fill("2");
    await save(p);

    await nav(p, "Monthly roster");
    await btn(p, "Finalise").click();
    await confirm(p);
    await expect(p.locator(".state")).toHaveText("Finalised");
    await btn(p, "Next month").click();
    await btn(p, "Generate roster").click();
    await confirm(p);
    await expect(p.locator(".state")).toHaveText("Draft");

    await p.route("**/api/rosters/*", (route) => route.abort());
    await p.reload();
    await expect(
      p.getByRole("alert").filter({ hasText: "Failed to fetch" }),
    ).toBeVisible();
    await p.unroute("**/api/rosters/*");
    await btn(p, "Retry / reload").click();
    await expect(p.getByLabel("Select month")).toHaveValue("2027-02");
    await expect(p.locator(".state")).toHaveText("Draft");
    await btn(p, "Previous month").click();
    await expect(p.locator(".state")).toHaveText("Finalised");
  });

  test("Grove surplus absorbs one absence, second creates one gap", async ({
    page: p,
  }) => {
    for (const id of ["aman", "neha"]) {
      await addTimeOff(p, id, "2027-01-11");
      await nav(p, "Coverage");
      await p.getByLabel("Day", { exact: true }).selectOption("2027-01-11");
      await p.getByLabel("All brands").selectOption("grove");
      await expect(p.locator(".summary")).toContainText(
        id === "aman" ? "2/2" : "1/2",
      );
    }
    await expect(p.getByRole("row").filter({ hasText: "Grove" })).toContainText(
      "1 missing",
    );
  });

  test("finalised CSV keeps original data after later edits", async ({
    page: p,
  }) => {
    await btn(p, "View roster").click();
    await btn(p, "Finalise").click();
    await confirm(p);
    await addTimeOff(p, "rahul", "2027-01-11");
    await nav(p, "Monthly roster");
    await expect(p.locator(".state")).toHaveText("Revised draft");
    await btn(p, "Export").click();
    for (const old of [false, true]) {
      const download = p.waitForEvent("download");
      await p
        .getByRole("button", {
          name: old ? /Finalised revision/ : /Download current/,
        })
        .click();
      const file = await download;
      const csv = await (
        await import("node:fs/promises")
      ).readFile(await file.path(), "utf8");
      const row = csv
        .split("\r\n")
        .find((line) => line.startsWith('"2027-01-11","River","CS"'));
      expect(row).toContain(
        old ? '"Open","1","1","0","Rahul Mehta"' : '"Blocking","1","0","1",""',
      );
    }
  });

  test("new service, assignment, manual lock, rejected overlap and removal", async ({
    page: p,
  }) => {
    const dialog = p.getByRole("dialog").last();
    await nav(p, "Brands & rules");
    await btn(p, "Add brand").click();
    await dialog.getByLabel("Name").fill("Spruce");
    await save(p);
    await btn(p, "Services").first().click();
    await btn(p, "Add service").click();
    await dialog
      .getByRole("combobox", { name: "Brand" })
      .selectOption({ label: "Spruce" });
    await dialog.getByRole("combobox", { name: "Process" }).selectOption("CS");
    await save(p);
    await nav(p, "People & pods");
    await btn(p, "Assignments").first().click();
    await btn(p, "Add assignment").click();
    await dialog
      .getByRole("combobox", { name: "Employee" })
      .selectOption("priya");
    await dialog
      .getByRole("combobox", { name: "Service" })
      .selectOption({ label: "Spruce · CS · 09:00–18:00" });
    await save(p);
    await nav(p, "Monthly roster");
    await btn(p, "Priya Sharma 11 Jan Available").click();
    await btn(p, "Add duty").click();
    await dialog
      .getByRole("combobox", { name: "Service" })
      .selectOption({ label: "Spruce · CS · 09:00–18:00" });
    await save(p);
    await btn(p, "Priya Sharma 11 Jan 1 duty").click();
    await expect(dialog).toContainText("Manual lock");
    await btn(p, "Add duty").click();
    await dialog
      .getByRole("combobox", { name: "Service" })
      .selectOption("river-CS");
    await btn(p, "Preview changes").click();
    await expect(dialog).toContainText("Overlaps an existing duty");
    await dialog.getByRole("button", { name: "Close" }).click();
    await btn(p, "Remove").click();
    await confirm(p);
    await expect(btn(p, "Priya Sharma 11 Jan Available")).toBeVisible();
  });

  test("a stale second tab cannot overwrite a newer edit", async ({
    page: p,
    context,
  }) => {
    const other = await context.newPage();
    await other.goto("/");
    await expect(other.getByText("811 of 811 positions")).toBeVisible();
    await nav(other, "Availability");
    await btn(other, "Add time off").click();
    const dialog = other.getByRole("dialog");
    await dialog
      .getByRole("combobox", { name: "Employee" })
      .selectOption("rahul");
    await dialog.getByLabel("Start date").fill("2027-01-11");
    await btn(other, "Preview changes").click();
    await expect(btn(other, "Confirm")).toBeVisible();

    await addTimeOff(p, "priya", "2027-01-11", "Unavailable", "11:00", "15:00");

    await btn(other, "Confirm").click();
    await expect(other.getByText(/Another tab saved changes/)).toBeVisible();
    await btn(other, "Retry / reload").click();
    await expect(
      other.getByRole("row").filter({ hasText: "Priya Sharma" }),
    ).toContainText("Unavailable");

    await addTimeOff(other, "rahul", "2027-01-11");
    await openRiverDay(other);
    await expect(
      other.getByText("No qualified replacement available"),
    ).toHaveCount(2);
  });

  test("change pod lead, set a soft preference, add and remove a holiday", async ({
    page: p,
  }) => {
    const dialog = p.getByRole("dialog");
    await nav(p, "People & pods");
    await btn(p, "Pods").click();
    const atlas = p.getByRole("row").filter({ hasText: "Atlas" });
    await atlas.getByRole("button", { name: "Set lead" }).click();
    await dialog
      .getByRole("combobox", { name: "Employee" })
      .selectOption("rahul");
    await save(p);
    await expect(atlas).toContainText("Rahul Mehta");

    await btn(p, "Employees").click();
    await btn(p, "Edit Rahul Mehta").click();
    await dialog
      .getByRole("group", { name: /Preferred off/ })
      .getByText("Mon")
      .click();
    await save(p);
    await nav(p, "Overview");
    await p.getByRole("button", { name: /8 preference or pending/ }).click();
    await expect(p.locator(".summary")).toContainText("8 warnings");

    await nav(p, "Availability");
    await btn(p, "Holidays").click();
    await btn(p, "Add holiday").click();
    await dialog.getByLabel("Date", { exact: true }).fill("2027-01-11");
    await dialog.getByLabel("Holiday name").fill("Test holiday");
    await save(p);
    await openRiverDay(p);
    await expect(p.locator(".summary")).toContainText("No coverage required");

    await nav(p, "Availability");
    await btn(p, "Holidays").click();
    await btn(p, "Edit Test holiday").click();
    await btn(p, "Remove").click();
    await confirm(p);
    await openRiverDay(p);
    await expect(p.locator(".summary")).toContainText("2/2");
  });
});
