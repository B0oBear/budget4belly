// Regular costs and regular income (both in the `bills` table, told apart by `kind`): when each one is due, and what it comes to in a month.
import { addDays, addMonths, dayName, fullDate, MONDAY, monthOf, shortDate, weekOf } from "./plan";

export const REPEATS = { week: "Every week", "2weeks": "Every 2 weeks", "4weeks": "Every 4 weeks", month: "Every month", year: "Every year" };
export type Repeat = keyof typeof REPEATS;
export const BILL_CATEGORIES = ["Home", "Energy", "Childcare", "Phone and internet", "Transport", "Subscriptions", "Other"] as const;
export const INCOME_CATEGORIES = ["Work", "Benefits", "Pension", "Family", "Other"] as const;
export type BillCategory = (typeof BILL_CATEGORIES)[number] | (typeof INCOME_CATEGORIES)[number];
export type BillKind = "cost" | "income";
export const CATEGORIES_OF: Record<BillKind, readonly BillCategory[]> = { cost: BILL_CATEGORIES, income: INCOME_CATEGORIES };

type Quick = { name: string; category: BillCategory; repeats: Repeat };
/** Buttons that start off a new cost. */
const QUICK_COSTS: Quick[] = [
  { name: "Rent", category: "Home", repeats: "month" },
  { name: "Council tax", category: "Home", repeats: "month" },
  { name: "Water", category: "Home", repeats: "month" },
  { name: "Electric", category: "Energy", repeats: "month" },
  { name: "Gas", category: "Energy", repeats: "month" },
  { name: "Nursery", category: "Childcare", repeats: "week" },
  { name: "Phone", category: "Phone and internet", repeats: "month" },
  { name: "Broadband", category: "Phone and internet", repeats: "month" },
  { name: "Car insurance", category: "Transport", repeats: "year" },
  { name: "TV streaming", category: "Subscriptions", repeats: "month" },
];
/** The same for income. Wages aren't here because the monthly income in settings already counts them. */
const QUICK_INCOME: Quick[] = [
  { name: "Child Benefit", category: "Benefits", repeats: "4weeks" },
  { name: "Universal Credit", category: "Benefits", repeats: "month" },
  { name: "Second job", category: "Work", repeats: "month" },
  { name: "Child maintenance", category: "Family", repeats: "month" },
  { name: "State Pension", category: "Pension", repeats: "4weeks" },
];
export const QUICK: Record<BillKind, Quick[]> = { cost: QUICK_COSTS, income: QUICK_INCOME };

/** "from": a new price from that date on. "once": one payment's own amount (0 when it's skipped), under its `key`. */
export type BillChange = { kind: "from" | "once"; date: string; amount: number };
export type Bill = {
  id: number; kind: BillKind; name: string; category: BillCategory; repeats: Repeat;
  /** The price before any "from" change. */
  amount: number;
  /** Any date it falls on: gives the weekday, day of the month, or day of the year. Null is monthly with no date set. */
  due: string | null;
  starts: string | null; ends: string | null;
  changes: BillChange[];
};
export type Payment = {
  bill: Bill; date: string | null; amount: number;
  /** What it would cost without its own amount. */
  usual: number;
  skipped: boolean; changed: boolean;
  /** The Monday of its week, or the 1st of its month, so moving the due day keeps the payment's own amount. */
  key: string;
};

const DAYS: Partial<Record<Repeat, number>> = { week: 7, "2weeks": 14, "4weeks": 28 };
export const byWeek = (r: Repeat) => r in DAYS;

/** The dates in the month, ignoring start and end. No set date gives the 1st. */
function datesIn({ repeats, due }: Bill, month: string): string[] {
  const first = `${month}-01`;
  if (!due) return [first];
  const last = addDays(`${addMonths(month, 1)}-01`, -1);
  const step = DAYS[repeats];
  if (step) {
    const gap = Math.round((Date.parse(due) - Date.parse(first)) / 86_400_000);
    const dates: string[] = [];
    for (let d = addDays(first, ((gap % step) + step) % step); d <= last; d = addDays(d, step)) dates.push(d);
    return dates;
  }
  if (repeats === "year" && due.slice(5, 7) !== month.slice(5)) return [];
  const day = `${month}-${due.slice(8)}`;
  return [day < last ? day : last]; // the 31st is the last day of a shorter month
}

/** One cost's payments in a month, in date order. Skipped ones are included, at 0. */
export function paymentsIn(bill: Bill, month: string): Payment[] {
  // without a due date only the month can be compared
  const at = (d: string) => (bill.due ? d : `${monthOf(d)}-01`);
  const prices = bill.changes.filter((c) => c.kind === "from").sort((a, b) => a.date.localeCompare(b.date));
  return datesIn(bill, month)
    .filter((d) => (!bill.starts || d >= at(bill.starts)) && (!bill.ends || d <= at(bill.ends)))
    .map((d) => {
      const key = byWeek(bill.repeats) ? weekOf(d, MONDAY) : `${month}-01`;
      const usual = prices.filter((c) => at(c.date) <= d).at(-1)?.amount ?? bill.amount;
      const own = bill.changes.find((c) => c.kind === "once" && c.date === key);
      return { bill, date: bill.due && d, amount: own?.amount ?? usual, usual, skipped: own?.amount === 0, changed: !!own, key };
    });
}
/** Every cost's payments in a month, in date order. */
export const allPayments = (bills: Bill[], month: string) =>
  bills.flatMap((b) => paymentsIn(b, month)).sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || b.amount - a.amount);
export const totalOf = (payments: { amount: number }[]) => payments.reduce((n, p) => n + p.amount, 0);

/** The payments on the next day anything is due, today included. Looks a year ahead. */
export function nextDue(bills: Bill[], today: string): Payment[] {
  for (let i = 0; i <= 12; i++) {
    const ahead = allPayments(bills, addMonths(monthOf(today), i)).filter((p) => p.date && p.date >= today && !p.skipped);
    if (ahead.length) return ahead.filter((p) => p.date === ahead[0].date);
  }
  return [];
}

export function ordinal(n: number) {
  const end = n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${end}`;
}
/** "Every Thursday", "Monthly on the 15th" */
export function schedule({ repeats, due }: Pick<Bill, "repeats" | "due">) {
  if (!due) return "Monthly, no date set";
  if (repeats === "week") return `Every ${dayName(due)}`;
  if (repeats === "month") return `Monthly on the ${ordinal(Number(due.slice(8)))}`;
  if (repeats === "year") return `Every year on ${shortDate(due)}`;
  return `${REPEATS[repeats]} on ${dayName(due)}`;
}
/** What else to say about a cost: when it starts and stops, and prices still to come. */
export function notes(b: Bill, today: string, fmt: (n: number) => string): string[] {
  return [
    b.starts && b.starts > today && `Starts ${fullDate(b.starts)}`,
    b.ends && `${b.ends < today ? "Ended" : "Ends"} ${fullDate(b.ends)}`,
    ...b.changes.filter((c) => c.kind === "from" && c.date > today).sort((x, y) => x.date.localeCompare(y.date)).map((c) => `${fmt(c.amount)} from ${fullDate(c.date)}`),
  ].filter((x): x is string => !!x);
}
/** The price on a day, for a cost's row in the list. */
export const priceOn = (b: Bill, day: string) =>
  b.changes.filter((c) => c.kind === "from" && c.date <= day).sort((x, y) => x.date.localeCompare(y.date)).at(-1)?.amount ?? b.amount;
