import { useEffect, useRef, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  pages,
  directoryTabs,
  rosterTabs,
  type Page,
  type Filters,
} from "./shared";

const routes: Record<Page, string> = {
  Overview: "/overview",
  "Monthly roster": "/roster",
  Coverage: "/coverage",
  "People & pods": "/people",
  "Brands & rules": "/brands",
  Availability: "/availability",
};
const validMonth = /^20\d{2}-(0[1-9]|1[0-2])$/;

function readFilters(
  page: Page,
  month: string,
  params: URLSearchParams,
): Filters {
  const result: Filters = {};
  const tab = params.get("tab");
  const tabs: string[] =
    page === "Monthly roster" ? rosterTabs : (directoryTabs[page] ?? []);
  if (tab && tabs.includes(tab)) result.tab = tab;
  for (const key of [
    "search",
    "pod",
    "person",
    "brand",
    "process",
    "status",
    "kind",
  ] as const) {
    const value = params.get(key);
    if (value) result[key] = value;
  }
  const day = params.get("day");
  if (
    day?.startsWith(month + "-") &&
    /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    new Date(day + "T00:00:00Z").toJSON()?.slice(0, 10) === day
  )
    result.day = day;
  if (params.get("monthOnly") === "true") result.monthOnly = true;
  if (params.get("layout") === "Table") result.layout = "Table";
  return result;
}

function href(page: Page, month: string, filters: Filters) {
  const params = new URLSearchParams({ month });
  for (const [key, value] of Object.entries(filters)) {
    if (value && (key !== "day" || String(value).startsWith(month + "-")))
      params.set(key, String(value));
  }
  return routes[page] + "?" + params;
}

export function useNavigation() {
  const pathname = usePathname();
  const router = useRouter();
  const [navigating, startNavigation] = useTransition();
  const params = useSearchParams();
  const page = pages.find((p) => routes[p] === pathname) ?? "Overview";
  const rawMonth = params.get("month") || "";
  const month = validMonth.test(rawMonth) ? rawMonth : "2027-01";
  const f = readFilters(page, month, params);
  const saved = useRef<Partial<Record<Page, Filters>>>({});
  useEffect(() => {
    saved.current[page] = readFilters(page, month, params);
    document.title = page + " | RosterFlow";
  }, [page, month, params]);

  function navigate(target: Page, filters?: Filters) {
    const url = href(target, month, filters ?? saved.current[target] ?? {});
    startNavigation(() => router.push(url));
  }
  function changeMonth(next: string) {
    if (validMonth.test(next) && next !== month)
      startNavigation(() =>
        router.push(href(page, next, f), { scroll: false }),
      );
  }
  function filter(change: Filters, clear = false) {
    // Replace in place so typing in search doesn't create a history entry per key.
    const current = readFilters(
      page,
      month,
      new URLSearchParams(window.location.search),
    );
    const next = clear ? change : { ...current, ...change };
    window.history.replaceState(null, "", href(page, month, next));
  }
  const group = directoryTabs[page];
  const table = group?.find((t) => t === f.tab) ?? group?.[0] ?? "people";
  return { page, month, f, table, navigate, changeMonth, filter, navigating };
}
